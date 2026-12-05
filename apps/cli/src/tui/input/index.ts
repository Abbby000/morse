import { APPROVAL_ORDER } from "../approval-labels";
import { handleConnectInput } from "../connect-input";
import { withEffect } from "../state/effects";
import {
  isRunning,
  selectTranscript,
  setComposer,
  shouldExitOnInterrupt,
} from "../state/state";
import type {
  AppState,
  ApprovalChoice,
  InputEvent,
  KeyLike,
  UiIntent,
} from "../types";
import { applyCommand, completeCommand } from "./commands";
import { applyEdit } from "./edits";
import { applyHistory, draftHistory, historyText } from "./history";
import { intentForEvent } from "./keys";
import { isSlashParent, slashMatches, slashMenu, syncSlash } from "./slash";

export function handleInput(state: AppState, event: InputEvent): AppState {
  if (event.kind === "key") {
    const lower = event.input.toLowerCase();
    if (event.key.ctrl && lower === "c") return interrupt(state, event.now);
    if (state.approval !== null) {
      return handleApprovalKey(state, event.input, event.key);
    }
  }
  if (state.connect !== null) return handleConnectInput(state, event);
  if (event.kind === "key") {
    // Escape stops an active run; while idle it keeps its clear-draft meaning.
    if (event.key.escape && isRunning(state)) {
      return interrupt(state, event.now);
    }
    // Ctrl+D exits from an empty composer; while editing it deletes forward.
    if (
      event.key.ctrl &&
      event.input.toLowerCase() === "d" &&
      state.composer.text === "" &&
      !isRunning(state)
    ) {
      return withEffect(state, { kind: "exit" });
    }
  }
  return applyIntent(state, intentForEvent(event));
}

export function beginRun(state: AppState, prompt: string): AppState {
  const submitted = prompt.trim();
  if (submitted === "") return state;
  return {
    ...state,
    composer: { ...state.composer, text: "", cursor: 0, locked: true },
    viewport: { offset: 0 },
    slash: null,
    history: {
      entries: [...state.history.entries.slice(-49), submitted],
      draft: "",
      mode: "draft",
    },
    run: {
      ...state.run,
      phase: "thinking",
      startedAt: Date.now(),
      activeToolId: undefined,
    },
    ui: { ...state.ui, lastInterruptAt: null },
  };
}

export function finishRun(state: AppState, cancelled = false): AppState {
  const [next, ...queued] = state.composer.queued;
  const finished: AppState = {
    ...state,
    composer: { ...state.composer, locked: false, queued },
    slash: null,
    run: {
      ...state.run,
      phase: cancelled ? "cancelled" : state.run.phase,
      activeToolId: undefined,
    },
  };
  return next === undefined
    ? finished
    : withEffect(finished, { kind: "submit", prompt: next });
}

function applyIntent(state: AppState, intent: UiIntent): AppState {
  if (state.approval !== null) return state;
  switch (intent.kind) {
    case "ignore":
      return state;
    case "edit": {
      const view = applyEdit(
        { text: state.composer.text, cursor: state.composer.cursor },
        intent.op,
      );
      if (
        intent.op.kind === "backspace" &&
        isSlashParent(view.text) &&
        slashMenu(state) !== null
      ) {
        return setComposer(
          {
            ...state,
            history: draftHistory(state.history, view.text),
            slash: null,
          },
          view,
        );
      }
      return syncSlash(
        setComposer(
          { ...state, history: draftHistory(state.history, view.text) },
          view,
        ),
      );
    }
    case "history": {
      const menu = slashMenu(state);
      const emptyQuery =
        state.slash?.kind === "commands" &&
        state.composer.text === "/" &&
        state.history.entries.some((entry) => entry.trim() !== "");
      if (menu !== null && state.slash !== null && !emptyQuery) {
        const step = intent.direction === -1 ? -1 : 1;
        const selected =
          (menu.selected + step + menu.items.length) % menu.items.length;
        return { ...state, slash: { ...state.slash, selected } };
      }
      const history = applyHistory(
        state.history,
        intent.direction,
        state.composer.text,
      );
      if (history === state.history) return state;
      const text = historyText(history);
      return syncSlash(
        setComposer({ ...state, history }, { text, cursor: text.length }),
      );
    }
    case "submit": {
      const menu = slashMenu(state);
      const item = menu?.items[menu.selected];
      if (item !== undefined) {
        return item.open
          ? insertSlash(state, `${item.command} `)
          : submit(insertSlash(state, item.command));
      }
      return submit(state);
    }
    case "clear": {
      if (slashMenu(state) !== null) return { ...state, slash: null };
      return setComposer(
        { ...state, history: draftHistory(state.history, "") },
        { text: "", cursor: 0 },
      );
    }
    case "dismissSlash":
      return state.slash === null ? state : { ...state, slash: null };
    case "toggleReasoning":
      return toggleUi(state, { showReasoning: !state.ui.showReasoning });
    case "scroll": {
      const max = renderedCount(state);
      const offset = Math.max(
        0,
        Math.min(max, state.viewport.offset - intent.direction),
      );
      if (offset === state.viewport.offset) return state;
      return { ...state, viewport: { offset } };
    }
    case "interrupt":
      return interrupt(state, Date.now());
    case "complete": {
      const typed = state.composer.text;
      if (slashMatches(typed).some((command) => command.name === typed)) {
        return insertSlash(state, `${typed} `);
      }
      const menu = slashMenu(state);
      const item = menu?.items[menu.selected];
      if (item !== undefined) {
        return insertSlash(
          state,
          item.open ? `${item.command} ` : item.command,
        );
      }
      const completed = completeCommand(typed);
      if (completed === null) return state;
      return insertSlash(state, completed);
    }
  }
}

function renderedCount(state: AppState): number {
  const visible = (item: { kind: string }): boolean =>
    item.kind !== "reasoning" || state.ui.showReasoning;
  return (
    selectTranscript(state).filter(visible).length +
    state.live.filter(visible).length
  );
}

function insertSlash(state: AppState, text: string): AppState {
  return syncSlash(
    setComposer(
      { ...state, history: draftHistory(state.history, text) },
      { text, cursor: text.length },
    ),
  );
}

function submit(state: AppState): AppState {
  const prompt = state.composer.text.trim();
  if (prompt === "") return state;
  const cleared = {
    ...setComposer(state, { text: "", cursor: 0 }),
    slash: null,
  };
  const command = applyCommand(cleared, prompt);
  if (command !== null) return command;
  if (isRunning(state)) {
    return {
      ...cleared,
      composer: {
        ...cleared.composer,
        queued: [...cleared.composer.queued, prompt],
      },
    };
  }
  return withEffect(cleared, { kind: "submit", prompt });
}

function interrupt(state: AppState, now: number): AppState {
  if (shouldExitOnInterrupt(state.ui.lastInterruptAt, now)) {
    return withEffect(state, { kind: "exit" });
  }
  return {
    ...state,
    ui: { ...state.ui, lastInterruptAt: now },
    effects: [...state.effects, { kind: "abort" }],
  };
}

function handleApprovalKey(
  state: AppState,
  input: string,
  key: KeyLike,
): AppState {
  const approval = state.approval;
  if (approval === null) return state;
  if (/^[1-9]$/.test(input)) {
    const choice = approval.choices[Number(input) - 1];
    if (choice !== undefined) return chooseApproval(state, choice);
  }
  const lower = input.toLowerCase();
  if (key.escape || lower === "n") return chooseApproval(state, "deny");
  if (lower === "y") return chooseApproval(state, "allow_once");
  if (lower === "a") return chooseApproval(state, "allow_session");
  if (key.leftArrow || key.upArrow) return moveApproval(state, -1);
  if (key.rightArrow || key.downArrow || key.tab) return moveApproval(state, 1);
  if (key.return) {
    const choice = approval.choices[approval.selected] ?? "deny";
    return chooseApproval(state, choice);
  }
  return state;
}

function chooseApproval(state: AppState, choice: ApprovalChoice): AppState {
  const approval = state.approval;
  if (approval === null) return state;
  const running = isRunning(state);
  return withEffect(
    {
      ...state,
      approval: null,
      composer: { ...state.composer, locked: running },
      run: {
        ...state.run,
        phase: running ? "tool_running" : state.run.phase,
      },
    },
    {
      kind: "resolveApproval",
      id: approval.id,
      choice,
      remember: choice === "allow_session",
      command: approval.request.command,
    },
  );
}

function moveApproval(state: AppState, step: -1 | 1): AppState {
  const approval = state.approval;
  if (approval === null) return state;
  const selected = Math.max(
    0,
    Math.min(APPROVAL_ORDER.length - 1, approval.selected + step),
  );
  if (selected === approval.selected) return state;
  return { ...state, approval: { ...approval, selected } };
}

function toggleUi(state: AppState, patch: Partial<AppState["ui"]>): AppState {
  return {
    ...state,
    ui: { ...state.ui, ...patch },
    history: draftHistory(state.history, state.composer.text),
  };
}
