import type { AgentEvent, ToolResult } from "@morse/core";
import { formatTokens, summarizeToolArgs } from "@morse/ui";
import type { ThemeMode } from "@morse/ui/theme";
import { APPROVAL_HINT } from "../approval-labels";
import { makeId } from "../ids";
import type {
  ConnectModelView,
  ConnectProviderView,
  ConnectView,
} from "../../connect/bridge";
import type {
  AppState,
  ConnectStep,
  Effect,
  HistoryState,
  ToolCallState,
  TranscriptItem,
} from "../types";

export type TuiConfig = {
  readonly model: string;
  readonly effort?: string | undefined;
  readonly cwd?: string | undefined;
  readonly watch?: boolean | undefined;
  readonly recordPath?: string | undefined;
  readonly reasoning?: boolean | undefined;
  readonly theme?: ThemeMode | "auto" | undefined;
  readonly models?: readonly ConnectModelView[] | undefined;
};

export function initialState(config: TuiConfig): AppState {
  return {
    ui: {
      showReasoning: config.reasoning ?? false,
      theme: config.theme ?? "auto",
      lastInterruptAt: null,
    },
    session: {
      cwd: config.cwd ?? process.cwd(),
      model: config.model,
      effort: config.effort,
      watch: config.watch ?? false,
      recordPath: config.recordPath,
    },
    run: {
      phase: "idle",
      startedAt: Date.now(),
      usage: { inputTokens: 0, outputTokens: 0 },
      turns: 0,
      contextPercent: 0,
    },
    settled: [],
    live: [],
    viewport: { offset: 0 },
    composer: {
      text: "",
      cursor: 0,
      locked: false,
      queued: [],
    },
    history: emptyHistory(),
    catalog: { models: config.models ?? [] },
    slash: null,
    approval: null,
    connect: null,
    effects: [],
  };
}

export function emptyHistory(): HistoryState {
  return { entries: [], draft: "", mode: "draft" };
}

export const ACTIVE_PHASES: ReadonlySet<AppState["run"]["phase"]> = new Set([
  "thinking",
  "streaming",
  "tool_running",
  "awaiting_approval",
  "compacting",
]);

export const INTERRUPT_EXIT_WINDOW_MS = 1000;

export function shouldExitOnInterrupt(
  last: number | null,
  now: number,
): boolean {
  return last !== null && now - last < INTERRUPT_EXIT_WINDOW_MS;
}

export function isRunning(state: AppState): boolean {
  return ACTIVE_PHASES.has(state.run.phase);
}

export function resetTranscript(state: AppState): AppState {
  return {
    ...state,
    settled: [],
    live: [],
    viewport: { offset: 0 },
    composer: {
      text: "",
      cursor: 0,
      locked: false,
      queued: [],
    },
    history: emptyHistory(),
    slash: null,
    approval: null,
    connect: null,
    run: {
      phase: "idle",
      startedAt: Date.now(),
      usage: { inputTokens: 0, outputTokens: 0 },
      turns: 0,
      contextPercent: 0,
    },
  };
}

export function statusSummary(state: AppState): string {
  const run = state.run;
  return [
    `model ${state.session.model}`,
    `cwd ${state.session.cwd}`,
    `phase ${run.phase}`,
    `${run.turns} turns`,
    `${formatTokens(run.usage.inputTokens)} in / ${formatTokens(run.usage.outputTokens)} out`,
    `ctx ${run.contextPercent}%`,
  ].join(" · ");
}

export function statusView(state: AppState, view: string): string {
  const run = state.run;
  switch (view.toLowerCase()) {
    case "":
    case "all":
      return statusSummary(state);
    case "session":
      return [
        `model ${state.session.model}`,
        `cwd ${state.session.cwd}`,
        `phase ${run.phase}`,
        `${run.turns} turns`,
        `theme ${state.ui.theme}`,
      ].join(" · ");
    case "usage":
      return `${formatTokens(run.usage.inputTokens)} in / ${formatTokens(run.usage.outputTokens)} out`;
    case "context":
      return `ctx ${run.contextPercent}%`;
    default:
      return `unknown status view ${view}. Use all, session, usage, or context`;
  }
}

export function hintFor(state: AppState, now: number = Date.now()): string {
  if (state.approval !== null) return APPROVAL_HINT;
  if (state.connect !== null) {
    return state.connect.busy
      ? "working · please wait"
      : "enter confirm · esc cancel";
  }
  if (shouldExitOnInterrupt(state.ui.lastInterruptAt, now)) {
    return "interrupted · ctrl+c again to quit";
  }
  if (isRunning(state)) return "ctrl+c stop · again within 1s quits";
  if (state.run.phase === "cancelled") {
    return "interrupted · ctrl+c twice to quit";
  }
  return "enter send · alt+enter newline · /help";
}

export function reduce(state: AppState, event: AgentEvent): AppState {
  switch (event.type) {
    case "run_start":
      return {
        ...state,
        viewport: { offset: 0 },
        run: {
          ...state.run,
          phase: "thinking",
          startedAt: Date.now(),
          activeToolId: undefined,
        },
      };
    case "user_message":
      return appendSettled(state, {
        id: id(),
        kind: "user",
        text: event.text,
        ts: Date.now(),
      });
    case "reasoning_delta": {
      const next = appendStream(state, "reasoning", event.text);
      return { ...next, run: { ...next.run, phase: "thinking" } };
    }
    case "assistant_text_delta": {
      const next = appendStream(state, "assistant", event.text);
      return { ...next, run: { ...next.run, phase: "streaming" } };
    }
    case "assistant_reset":
      return {
        ...state,
        live: state.live.filter(
          (item) => item.kind !== "assistant" && item.kind !== "reasoning",
        ),
        run: { ...state.run, phase: "thinking", activeToolId: undefined },
      };
    case "tool_call": {
      const next = archiveLiveText(finalizeStreaming(state));
      const call: ToolCallState = {
        id: id(),
        info: event.call,
        summary: summarizeToolArgs(event.call.name, event.call.args),
        phase: "running",
        startedAt: Date.now(),
      };
      return {
        ...next,
        approval: null,
        live: appendLiveCall(next.live, call),
        run: { ...next.run, phase: "tool_running", activeToolId: call.id },
      };
    }
    case "tool_result":
      return applyToolResult(state, event);
    case "usage":
      return {
        ...state,
        run: {
          ...state.run,
          turns:
            state.run.phase === "completed" ||
            state.run.phase === "cancelled" ||
            state.run.phase === "error"
              ? state.run.turns
              : state.run.turns + 1,
          usage: {
            inputTokens: Math.max(
              0,
              state.run.usage.inputTokens + event.usage.inputTokens,
            ),
            outputTokens: Math.max(
              0,
              state.run.usage.outputTokens + event.usage.outputTokens,
            ),
          },
        },
      };
    case "compaction":
      return {
        ...appendSettled(
          { ...state, run: { ...state.run, phase: "compacting" } },
          {
            id: id(),
            kind: "system",
            variant: "compaction",
            text: `Compacted ${event.removed} older item${event.removed === 1 ? "" : "s"}.`,
            ts: Date.now(),
          },
        ),
      };
    case "checkpoint_failed":
      return appendSettled(state, {
        id: id(),
        kind: "system",
        variant: "warn",
        text: `Checkpoint failed: ${event.error}`,
        ts: Date.now(),
      });
    case "run_complete": {
      const finalized = finalizeStreaming(state);
      const summaryUsage =
        event.usage.inputTokens === 0 && event.usage.outputTokens === 0
          ? finalized.run.usage
          : event.usage;
      return {
        ...finalized,
        settled: appendSettled(
          {
            ...finalized,
            settled: groupSettledToolCalls(finalized.settled, finalized.live),
          },
          {
            id: id(),
            kind: "run_summary",
            stopReason: event.stopReason,
            usage: summaryUsage,
            durationMs: event.durationMs,
            model: event.model,
            contextPercent: event.contextPercent,
            turns: finalized.run.turns,
            ts: Date.now(),
          },
        ).settled,
        live: [],
        slash: null,
        approval: null,
        run: {
          ...finalized.run,
          phase: "completed",
          durationMs: event.durationMs,
          activeToolId: undefined,
          contextPercent: event.contextPercent,
        },
      };
    }
    default: {
      const exhaustive: never = event;
      return exhaustive;
    }
  }
}

export function selectTranscript(state: AppState): readonly TranscriptItem[] {
  return state.settled.filter((item) => item.kind !== "run_summary");
}

export function settleRun(state: AppState): AppState {
  if (state.live.length === 0) return state;
  const finalized = finalizeStreaming(state);
  return {
    ...finalized,
    settled: groupSettledToolCalls(finalized.settled, finalized.live),
    live: [],
    run: { ...finalized.run, activeToolId: undefined },
  };
}

export function notice(
  state: AppState,
  text: string,
  variant: "error" | "warn",
): AppState {
  const next = settleRun(state);
  const appended = appendSettled(next, {
    id: id(),
    kind: "system",
    variant,
    text,
    ts: Date.now(),
  });
  return {
    ...appended,
    run: {
      ...appended.run,
      phase: variant === "error" ? "error" : appended.run.phase,
    },
  };
}

export function openConnect(
  state: AppState,
  step: ConnectStep,
  providers: readonly ConnectProviderView[],
  view: ConnectView | null = null,
): AppState {
  return {
    ...state,
    connect: { step, providers, view, busy: false, message: null },
  };
}

export function setConnectStep(state: AppState, step: ConnectStep): AppState {
  if (state.connect === null) return state;
  return { ...state, connect: { ...state.connect, step, message: null } };
}

export function setConnectBusy(state: AppState, busy: boolean): AppState {
  if (state.connect === null) return state;
  return {
    ...state,
    connect: {
      ...state.connect,
      busy,
      message: busy ? null : state.connect.message,
    },
  };
}

export function setConnectMessage(
  state: AppState,
  message: string | null,
): AppState {
  if (state.connect === null) return state;
  return { ...state, connect: { ...state.connect, message, busy: false } };
}

const CONNECT_EFFECT_KINDS: ReadonlySet<Effect["kind"]> = new Set([
  "connectCommand",
  "connectAddKey",
  "connectUseModel",
  "useModel",
]);

export function closeConnect(state: AppState): AppState {
  return {
    ...state,
    connect: null,
    effects: state.effects.filter(
      (effect) => !CONNECT_EFFECT_KINDS.has(effect.kind),
    ),
  };
}

export function setSessionSelection(
  state: AppState,
  patch: { model?: string; effort?: string | null },
): AppState {
  const session = { ...state.session };
  if (patch.model !== undefined) session.model = patch.model;
  if (patch.effort !== undefined) {
    if (patch.effort === null) delete session.effort;
    else session.effort = patch.effort;
  }
  return { ...state, session };
}

export function setComposer(
  state: AppState,
  patch: Partial<AppState["composer"]>,
): AppState {
  return { ...state, composer: { ...state.composer, ...patch } };
}

export function statusLine(state: AppState, text: string): AppState {
  const next = settleRun(state);
  return appendSettled(next, {
    id: id(),
    kind: "system",
    variant: "info",
    text,
    ts: Date.now(),
  });
}

export function groupSettledToolCalls(
  settled: readonly TranscriptItem[],
  live: readonly TranscriptItem[],
): TranscriptItem[] {
  const out = [...settled];
  let bucket: ToolCallState[] = [];
  const flush = (): void => {
    if (bucket.length === 0) return;
    out.push({ id: id(), kind: "tool_group", calls: bucket, ts: Date.now() });
    bucket = [];
  };
  for (const item of live) {
    if (item.kind === "tool_group") {
      for (const call of item.calls) {
        if (call.phase === "failed" || call.phase === "denied") {
          flush();
          out.push({
            id: id(),
            kind: "tool_group",
            calls: [call],
            ts: Date.now(),
          });
        } else {
          bucket.push(call);
        }
      }
      continue;
    }
    flush();
    out.push(item);
  }
  flush();
  return out.slice(-MAX_SETTLED_ITEMS);
}

function resultPhase(result: ToolResult): ToolCallState["phase"] {
  if (result.ok) return "done";
  return /the user denied permission/i.test(result.error) ? "denied" : "failed";
}

function applyToolResult(
  state: AppState,
  event: Extract<AgentEvent, { type: "tool_result" }>,
): AppState {
  const active = state.run.activeToolId;
  const identity = (info: { name: string; args: unknown }): string =>
    `${info.name}:${JSON.stringify(info.args)}`;
  const wanted = identity(event.call);
  const running = state.live.flatMap((item) =>
    item.kind === "tool_group"
      ? item.calls.filter((call) => call.phase === "running")
      : [],
  );
  const candidates = running.filter((call) => identity(call.info) === wanted);
  const matchId =
    candidates.find((call) => call.id === active)?.id ??
    (candidates.length === 1 ? candidates[0]?.id : undefined);
  let matched = false;
  let live = state.live.map((item) => {
    if (item.kind !== "tool_group" || matched) return item;
    let matchedHere = false;
    const calls = item.calls.map((call) => {
      if (matchedHere) return call;
      const matches = call.id === matchId;
      if (!matches) return call;
      matchedHere = true;
      return {
        ...call,
        phase: resultPhase(event.result),
        finishedAt: Date.now(),
        result: event.result,
      };
    });
    if (!matchedHere) return item;
    matched = true;
    return { ...item, calls };
  });

  if (!matched) {
    const call: ToolCallState = {
      id: id(),
      info: event.call,
      summary: summarizeToolArgs(event.call.name, event.call.args),
      phase: resultPhase(event.result),
      startedAt: Date.now(),
      finishedAt: Date.now(),
      result: event.result,
    };
    live = appendLiveCall(live, call);
  }

  return {
    ...state,
    live,
    run: { ...state.run, phase: "thinking", activeToolId: undefined },
  };
}

export const MAX_SETTLED_ITEMS = 1000;

/** Live tail keeps the most recent items, like the settled trim. */
export const MAX_LIVE_ITEMS = MAX_SETTLED_ITEMS;

/** Per-item cap on live streaming text; the tail is kept, like settled trim. */
export const MAX_LIVE_TEXT_CHARS = 30000;

function appendSettled(state: AppState, item: TranscriptItem): AppState {
  return {
    ...state,
    settled: [...state.settled, item].slice(-MAX_SETTLED_ITEMS),
  };
}

function appendStream(
  state: AppState,
  kind: "assistant" | "reasoning",
  text: string,
): AppState {
  const last = state.live.at(-1);
  if (last !== undefined && last.kind === kind && last.streaming) {
    return {
      ...state,
      live: state.live.map((item) =>
        item === last
          ? { ...item, text: (item.text + text).slice(-MAX_LIVE_TEXT_CHARS) }
          : item,
      ),
    };
  }
  return {
    ...state,
    live: [
      ...state.live,
      {
        id: id(),
        kind,
        text: text.slice(-MAX_LIVE_TEXT_CHARS),
        streaming: true,
        ts: Date.now(),
      },
    ].slice(-MAX_LIVE_ITEMS),
  };
}

function archiveLiveText(state: AppState): AppState {
  const tools = state.live.filter((item) => item.kind === "tool_group");
  const text = state.live.filter((item) => item.kind !== "tool_group");
  if (text.length === 0) return state;
  return {
    ...state,
    settled: [...state.settled, ...text].slice(-MAX_SETTLED_ITEMS),
    live: tools,
  };
}

function appendLiveCall(
  live: readonly TranscriptItem[],
  call: ToolCallState,
): TranscriptItem[] {
  const last = live.at(-1);
  if (last?.kind === "tool_group") {
    return [...live.slice(0, -1), { ...last, calls: [...last.calls, call] }];
  }
  return [
    ...live,
    { id: id(), kind: "tool_group" as const, calls: [call], ts: Date.now() },
  ].slice(-MAX_LIVE_ITEMS);
}

function finalizeStreaming(state: AppState): AppState {
  if (
    !state.live.some(
      (item) => item.kind === "assistant" || item.kind === "reasoning",
    )
  ) {
    return state;
  }
  return {
    ...state,
    live: state.live.map((item) =>
      item.kind === "assistant" || item.kind === "reasoning"
        ? { ...item, streaming: false }
        : item,
    ),
  };
}

function id(): string {
  return makeId();
}
