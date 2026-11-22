import type { Agent, AgentEvent, ApprovalRequest } from "@morse/core";
import { MorseError } from "@morse/core";
import { Box, Static, render, useApp, useInput } from "ink";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  formatTokens,
  resolveTheme,
  type Theme,
  type ThemeMode,
} from "@morse/ui";
import { themeFromEnv } from "./env";
import {
  initialState,
  notice,
  reduce,
  setComposer,
  statusLine,
  type TuiConfig,
} from "./state";
import { ThemeProvider } from "./theme";
import type { AppState, ApprovalChoice } from "./types";
import { ApprovalView } from "./components/approval";
import { Header, Rule, StatusBar, Welcome } from "./components/chrome";
import { Composer } from "./components/composer";
import { TranscriptItemView } from "./components/transcript";

type Recorder = ((event: AgentEvent) => void) | null | undefined;

export type InkTuiOptions = TuiConfig & {
  readonly agent: Agent;
  readonly recorder?: Recorder;
  readonly approvalBridge?: {
    request?: (request: ApprovalRequest) => Promise<boolean>;
  };
};

export function startInkTui(options: InkTuiOptions): Promise<void> {
  const theme = resolveTheme(options.theme ?? themeFromEnv(), {
    colorFgBg: process.env["COLORFGBG"],
  });
  return render(<MorseTui options={options} theme={theme} />, {
    exitOnCtrlC: false,
  })
    .waitUntilExit()
    .then(() => undefined);
}

export function MorseTui({
  options,
  theme,
}: {
  options: InkTuiOptions;
  theme: Theme;
}): ReactNode {
  const { exit } = useApp();
  const [state, setState] = useState<AppState>(() => initialState(options));
  const [running, setRunning] = useState(false);
  const [themeOverride, setThemeOverride] = useState<
    ThemeMode | "auto" | undefined
  >(undefined);
  const stateRef = useRef(state);
  stateRef.current = state;
  const abort = useRef<AbortController | null>(null);
  const remembered = useRef(new Set<string>());
  const approvalResolve = useRef<((allow: boolean) => void) | null>(null);
  const historyRef = useRef<string[]>([]);
  const historyIndexRef = useRef<number | null>(null);
  const lastInterrupt = useRef(0);
  const activeTheme =
    themeOverride === undefined
      ? theme
      : resolveTheme(themeOverride, { colorFgBg: process.env["COLORFGBG"] });

  const run = useCallback(
    async (prompt: string) => {
      if (running || prompt.trim() === "") return;
      const submitted = prompt.trim();
      historyRef.current = [...historyRef.current.slice(-49), submitted];
      historyIndexRef.current = null;
      setRunning(true);
      abort.current = new AbortController();
      setState((current) => ({
        ...current,
        composer: { ...current.composer, text: "", cursor: 0, locked: true },
        run: { ...current.run, phase: "thinking", startedAt: Date.now() },
      }));
      try {
        await options.agent.run(submitted, {
          signal: abort.current.signal,
          onEvent: (event) => {
            options.recorder?.(event);
            setState((current) => reduce(current, event));
          },
        });
      } catch (error) {
        const cancelled =
          error instanceof MorseError && error.kind === "cancelled";
        const text = cancelled
          ? "Interrupted"
          : error instanceof Error
            ? error.message
            : String(error);
        setState((current) =>
          notice(current, text, cancelled ? "warn" : "error"),
        );
      } finally {
        abort.current = null;
        setRunning(false);
        setState((current) => ({
          ...current,
          composer: { ...current.composer, locked: false },
        }));
      }
    },
    [options, running],
  );

  const askApproval = useCallback(
    (request: ApprovalRequest) =>
      new Promise<boolean>((resolve) => {
        if (remembered.current.has(request.command)) {
          resolve(true);
          return;
        }
        approvalResolve.current = resolve;
        setState((current) => ({
          ...current,
          approval: {
            id: id(),
            request,
            selected: 0,
            choices: ["allow_once", "allow_session", "deny"],
          },
          composer: { ...current.composer, locked: true },
          run: { ...current.run, phase: "awaiting_approval" },
        }));
      }),
    [],
  );

  useEffect(() => {
    const bridge = options.approvalBridge;
    if (bridge === undefined) return;
    bridge.request = askApproval;
    return () => {
      bridge.request = undefined;
    };
  }, [options.approvalBridge, askApproval]);

  const choose = useCallback(
    (choice: ApprovalChoice) => {
      const approval = stateRef.current.approval;
      if (approval === null) return;
      if (choice === "allow_session")
        remembered.current.add(approval.request.command);
      approvalResolve.current?.(choice !== "deny");
      approvalResolve.current = null;
      setState((current) => ({
        ...current,
        approval: null,
        composer: { ...current.composer, locked: running },
        run: { ...current.run, phase: running ? "tool_running" : "idle" },
      }));
    },
    [running],
  );

  useInput((input, key) => {
    const current = stateRef.current;

    if (current.approval !== null) {
      const digit = Number(input);
      if (
        input.length > 0 &&
        Number.isInteger(digit) &&
        digit >= 0 &&
        digit < current.approval.choices.length
      ) {
        const choice = current.approval.choices[digit];
        if (choice !== undefined) return choose(choice);
      }
      if (key.escape || input.toLowerCase() === "n") return choose("deny");
      if (input.toLowerCase() === "y") return choose("allow_once");
      if (input.toLowerCase() === "a") return choose("allow_session");
      if (
        key.leftArrow ||
        key.upArrow ||
        key.rightArrow ||
        key.downArrow ||
        key.tab
      ) {
        setState((value) => {
          if (value.approval === null) return value;
          const step = key.leftArrow || key.upArrow ? -1 : 1;
          return {
            ...value,
            approval: {
              ...value.approval,
              selected: Math.max(
                0,
                Math.min(
                  value.approval.choices.length - 1,
                  value.approval.selected + step,
                ),
              ),
            },
          };
        });
        return;
      }
      if (key.return) {
        const choice =
          current.approval.choices[current.approval.selected] ?? "deny";
        choose(choice);
      }
      return;
    }

    if (key.ctrl && input === "c") {
      const now = Date.now();
      if (now - lastInterrupt.current < 1000) {
        exit();
        return;
      }
      lastInterrupt.current = now;
      abort.current?.abort();
      return;
    }

    if (key.ctrl && input === "r") {
      historyIndexRef.current = null;
      setState((value) => ({
        ...value,
        ui: { ...value.ui, showReasoning: !value.ui.showReasoning },
      }));
      return;
    }

    if (key.escape) {
      setState((value) => setComposer(value, { text: "", cursor: 0 }));
      return;
    }

    if (key.return && !(key.meta || key.ctrl)) {
      const command = current.composer.text.trim();
      if (command === "/exit") {
        historyRef.current = [];
        historyIndexRef.current = null;
        exit();
        return;
      }
      if (command === "/reset") {
        options.agent.reset();
        setState((value) => ({
          ...initialState(options),
          ui: value.ui,
          composer: { ...value.composer, text: "", cursor: 0 },
        }));
        return;
      }
      if (command === "/help") {
        setState((value) =>
          notice(
            setComposer(value, { text: "", cursor: 0 }),
            "/reset clear conversation · /help · /exit quit · esc clears input",
            "warn",
          ),
        );
        return;
      }
      if (command === "/status") {
        setState((value) => statusLine(value, statusSummary(value)));
        return;
      }
      if (command === "/theme" || command.startsWith("/theme ")) {
        const arg = command.slice("/theme".length).trim().toLowerCase();
        const mode = arg === "" ? "auto" : arg;
        if (mode !== "dark" && mode !== "light" && mode !== "auto") {
          setState((value) =>
            statusLine(
              value,
              `/theme expects dark, light, or auto, got "${arg}"`,
            ),
          );
          return;
        }
        setThemeOverride(mode);
        setState((value) => ({
          ...value,
          ui: { ...value.ui, theme: mode },
        }));
        return;
      }
      void run(current.composer.text);
      return;
    }

    if (current.composer.locked) return;

    if (key.backspace || key.delete) {
      setState((value) => {
        const cursor = Math.max(0, value.composer.cursor - 1);
        return setComposer(value, {
          text:
            value.composer.text.slice(0, cursor) +
            value.composer.text.slice(value.composer.cursor),
          cursor,
        });
      });
      return;
    }

    if (key.leftArrow || key.rightArrow) {
      setState((value) =>
        setComposer(value, {
          cursor: Math.max(
            0,
            Math.min(
              value.composer.text.length,
              value.composer.cursor + (key.leftArrow ? -1 : 1),
            ),
          ),
        }),
      );
      return;
    }

    if (key.upArrow || key.downArrow) {
      if (current.composer.locked || current.composer.text.length > 0) return;
      const history = historyRef.current;
      if (key.upArrow) {
        const next = (historyIndexRef.current ?? history.length - 1) - 1;
        if (next < 0) return;
        historyIndexRef.current = next;
        const text = history[next];
        if (text === undefined) return;
        setState((value) => setComposer(value, { text, cursor: text.length }));
        return;
      }
      if (historyIndexRef.current === null) return;
      const forward = historyIndexRef.current + 1;
      if (forward >= history.length) {
        historyIndexRef.current = null;
        setState((value) => setComposer(value, { text: "", cursor: 0 }));
        return;
      }
      historyIndexRef.current = forward;
      const text = history[forward];
      if (text === undefined) return;
      setState((value) => setComposer(value, { text, cursor: text.length }));
      return;
    }

    if (key.return) {
      setState((value) =>
        setComposer(value, {
          text: `${value.composer.text.slice(0, value.composer.cursor)}\n${value.composer.text.slice(value.composer.cursor)}`,
          cursor: value.composer.cursor + 1,
        }),
      );
      return;
    }

    if (input !== "") {
      historyIndexRef.current = null;
      setState((value) =>
        setComposer(value, {
          text: `${value.composer.text.slice(0, value.composer.cursor)}${input}${value.composer.text.slice(value.composer.cursor)}`,
          cursor: value.composer.cursor + input.length,
        }),
      );
    }
  });

  return (
    <ThemeProvider theme={activeTheme}>
      <Box flexDirection="column">
        <Rule />
        <Header
          cwd={state.session.cwd}
          model={state.session.model}
          effort={state.session.effort}
        />
        {state.settled.length === 0 && state.live.length === 0 ? (
          <Welcome />
        ) : null}
        <Static items={state.settled}>
          {(item) => (
            <TranscriptItemView
              key={item.id}
              item={item}
              reasoning={state.ui.showReasoning}
            />
          )}
        </Static>
        {state.live.length > 0 ? (
          <Box flexDirection="column">
            {state.live.map((item) => (
              <TranscriptItemView
                key={item.id}
                item={item}
                reasoning={state.ui.showReasoning}
              />
            ))}
          </Box>
        ) : null}
        {state.approval === null ? null : (
          <ApprovalView approval={state.approval} />
        )}
        <Box marginTop={1}>
          <Rule />
        </Box>
        <Composer state={state.composer} />
        <Rule />
        <StatusBar
          phase={state.run.phase}
          startedAt={state.run.startedAt}
          hint={hintFor(state, running)}
          contextPercent={state.run.contextPercent}
        />
      </Box>
    </ThemeProvider>
  );
}

function hintFor(state: AppState, running: boolean): string {
  if (state.approval !== null)
    return "arrows select · enter confirm · esc deny · 1-3 quick pick";
  if (running) return "ctrl+c stop";
  return "enter send · alt+enter newline";
}

/** The `/status` readout: where we are, and what the run cost. */
function statusSummary(state: AppState): string {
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

function id(): string {
  return Math.random().toString(36).slice(2);
}
