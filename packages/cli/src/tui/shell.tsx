import type { Agent, AgentEvent, ApprovalRequest } from "@morse/core";
import { MorseError } from "@morse/core";
import { Box, Static, render, useApp, useInput } from "ink";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { resolveTheme, type Theme } from "@morse/ui";
import { themeFromEnv } from "./env";
import {
  initialState,
  notice,
  reduce,
  setComposer,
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
  const stateRef = useRef(state);
  stateRef.current = state;
  const abort = useRef<AbortController | null>(null);
  const remembered = useRef(new Set<string>());
  const approvalResolve = useRef<((allow: boolean) => void) | null>(null);

  const run = useCallback(
    async (prompt: string) => {
      if (running || prompt.trim() === "") return;
      setRunning(true);
      abort.current = new AbortController();
      setState((current) => ({
        ...current,
        composer: { ...current.composer, text: "", cursor: 0, locked: true },
        run: { ...current.run, phase: "thinking", startedAt: Date.now() },
      }));
      try {
        await options.agent.run(prompt, {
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
      abort.current?.abort();
      return;
    }

    if (key.escape) {
      setState((value) => setComposer(value, { text: "", cursor: 0 }));
      return;
    }

    if (key.return && !(key.meta || key.ctrl)) {
      const command = current.composer.text.trim();
      if (command === "/exit") {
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
            "/reset clear conversation · /exit quit · esc clear input",
            "warn",
          ),
        );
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
      setState((value) =>
        setComposer(value, {
          text: `${value.composer.text.slice(0, value.composer.cursor)}${input}${value.composer.text.slice(value.composer.cursor)}`,
          cursor: value.composer.cursor + input.length,
        }),
      );
    }
  });

  return (
    <ThemeProvider theme={theme}>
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
        />
      </Box>
    </ThemeProvider>
  );
}

function hintFor(state: AppState, running: boolean): string {
  if (state.approval !== null)
    return "arrows select · enter confirm · esc deny";
  if (running) return "ctrl+c stop";
  return "enter send · alt+enter newline";
}

function id(): string {
  return Math.random().toString(36).slice(2);
}
