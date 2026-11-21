import type { Agent, AgentEvent, ApprovalRequest } from "@morse/core";
import { MorseError } from "@morse/core";
import { Box, Static, Text, render, useApp, useInput } from "ink";
import { useCallback, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { THEME } from "../theme";
import { formatMarkdown } from "./markdown";
import type {
  AppState,
  ApprovalChoice,
  ToolCallState,
  TranscriptItem,
} from "./types";

type Recorder = ((event: AgentEvent) => void) | null | undefined;

export type InkTuiOptions = {
  agent: Agent;
  model: string;
  effort?: string;
  cwd?: string;
  watch?: boolean;
  recordPath?: string;
  recorder?: Recorder;
  reasoning?: boolean;
  approvalBridge?: { request?: (request: ApprovalRequest) => Promise<boolean> };
};

export function startInkTui(options: InkTuiOptions): Promise<void> {
  return render(<MorseTui options={options} />, {
    exitOnCtrlC: false,
  })
    .waitUntilExit()
    .then(() => undefined);
}

export function MorseTui({ options }: { options: InkTuiOptions }): ReactNode {
  const { exit } = useApp();
  const [state, setState] = useState(() => initialState(options));
  const [running, setRunning] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const abort = useRef<AbortController | null>(null);
  const remembered = useRef(new Set<string>());
  const approvalResolve = useRef<((allow: boolean) => void) | null>(null);

  const run = useCallback(
    async (prompt: string) => {
      if (running || !prompt.trim()) return;
      setRunning(true);
      abort.current = new AbortController();
      setState((s) => ({
        ...s,
        composer: { ...s.composer, text: "", cursor: 0, locked: true },
        run: { ...s.run, phase: "thinking", startedAt: Date.now() },
      }));
      try {
        await options.agent.run(prompt, {
          signal: abort.current.signal,
          onEvent: (event) => {
            options.recorder?.(event);
            setState((s) => reduce(s, event));
          },
        });
      } catch (error) {
        const text =
          error instanceof MorseError && error.kind === "cancelled"
            ? "Interrupted"
            : error instanceof Error
              ? error.message
              : String(error);
        setState((s) => notice(s, text, "error"));
      } finally {
        abort.current = null;
        setRunning(false);
        setState((s) => ({ ...s, composer: { ...s.composer, locked: false } }));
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
        setState((s) => ({
          ...s,
          approval: {
            id: id(),
            request,
            selected: 0,
            choices: ["allow_once", "allow_session", "deny"],
          },
          composer: { ...s.composer, locked: true },
          run: { ...s.run, phase: "awaiting_approval" },
        }));
      }),
    [],
  );
  if (options.approvalBridge) options.approvalBridge.request = askApproval;

  const choose = useCallback(
    (choice: ApprovalChoice) => {
      const approval = stateRef.current.approval;
      if (!approval) return;
      if (choice === "allow_session")
        remembered.current.add(approval.request.command);
      approvalResolve.current?.(choice !== "deny");
      approvalResolve.current = null;
      setState((s) => ({
        ...s,
        approval: null,
        composer: { ...s.composer, locked: running },
        run: { ...s.run, phase: running ? "tool_running" : "idle" },
      }));
    },
    [running],
  );

  useInput((input, key) => {
    const current = stateRef.current;
    if (current.approval) {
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
        setState((s) =>
          !s.approval
            ? s
            : {
                ...s,
                approval: {
                  ...s.approval,
                  selected: Math.max(
                    0,
                    Math.min(
                      2,
                      s.approval.selected +
                        (key.leftArrow || key.upArrow ? -1 : 1),
                    ),
                  ),
                },
              },
        );
        return;
      }
      if (key.return)
        choose(current.approval.choices[current.approval.selected] ?? "deny");
      return;
    }
    if (key.ctrl && input === "c") {
      abort.current?.abort();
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
        setState((s) => ({
          ...initialState(options),
          composer: { ...s.composer, text: "", cursor: 0 },
        }));
        return;
      }
      if (command === "/help") {
        setState((s) =>
          notice(
            { ...s, composer: { ...s.composer, text: "", cursor: 0 } },
            "/reset clear conversation · /exit quit",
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
      setState((s) => ({
        ...s,
        composer: {
          ...s.composer,
          text:
            s.composer.text.slice(0, Math.max(0, s.composer.cursor - 1)) +
            s.composer.text.slice(s.composer.cursor),
          cursor: Math.max(0, s.composer.cursor - 1),
        },
      }));
      return;
    }
    if (key.leftArrow || key.rightArrow) {
      setState((s) => ({
        ...s,
        composer: {
          ...s.composer,
          cursor: Math.max(
            0,
            Math.min(
              s.composer.text.length,
              s.composer.cursor + (key.leftArrow ? -1 : 1),
            ),
          ),
        },
      }));
      return;
    }
    if (key.return) {
      setState((s) => ({
        ...s,
        composer: {
          ...s.composer,
          text: `${s.composer.text.slice(0, s.composer.cursor)}\n${s.composer.text.slice(s.composer.cursor)}`,
          cursor: s.composer.cursor + 1,
        },
      }));
      return;
    }
    if (input)
      setState((s) => ({
        ...s,
        composer: {
          ...s.composer,
          text: `${s.composer.text.slice(0, s.composer.cursor)}${input}${s.composer.text.slice(s.composer.cursor)}`,
          cursor: s.composer.cursor + input.length,
        },
      }));
  });

  const items = useMemo(() => state.transcript, [state.transcript]);
  return (
    <Box
      flexDirection="column"
      height={process.stdout.rows}
      backgroundColor={THEME.surface.ink}
    >
      <Header state={state} />
      <Static items={items}>
        {(item) => (
          <Transcript
            key={item.id}
            item={item}
            reasoning={state.ui.showReasoning}
          />
        )}
      </Static>
      <Activity state={state} />
      {state.approval && <Approval approval={state.approval} />}
      <Composer state={state} />
    </Box>
  );
}

function Header({ state }: { state: AppState }) {
  return (
    <Box justifyContent="space-between">
      <Text color={THEME.accent.ink}>
        morse <Text dimColor>{state.session.cwd.replace(/\\/g, "/")}</Text>
      </Text>
      <Text dimColor>
        {state.session.model || "default"}
        {state.session.effort ? ` (${state.session.effort})` : ""}
      </Text>
    </Box>
  );
}
function Transcript({
  item,
  reasoning,
}: {
  item: TranscriptItem;
  reasoning: boolean;
}) {
  if (item.kind === "user")
    return (
      <Box marginTop={1}>
        <Text color={THEME.accent.ink}>› {item.text}</Text>
      </Box>
    );
  if (item.kind === "assistant")
    return (
      <Box marginTop={1} flexDirection="column">
        {formatMarkdown(item.text).map((line, i) => (
          <Text
            key={i}
            bold={line.kind === "heading"}
            dimColor={line.kind === "code"}
          >
            {line.content}
          </Text>
        ))}
      </Box>
    );
  if (item.kind === "reasoning")
    return reasoning ? <Text dimColor> thinking: {item.text}</Text> : null;
  if (item.kind === "tool") return <Tool call={item.call} />;
  if (item.kind === "system")
    return (
      <Text
        color={item.variant === "error" ? THEME.error.ink : THEME.warning.ink}
      >
        {" "}
        ! {item.text}
      </Text>
    );
  return (
    <Text dimColor>
      {" "}
      {item.model || "default"} · {item.turns} turns ·{" "}
      {(item.durationMs / 1000).toFixed(1)}s
    </Text>
  );
}
function Tool({ call }: { call: ToolCallState }) {
  const failed = call.phase === "failed" || call.phase === "denied";
  const done = call.phase === "done";
  return (
    <Box marginTop={1} flexDirection="column">
      <Text
        color={
          failed
            ? THEME.error.ink
            : done
              ? THEME.success.ink
              : THEME.warning.ink
        }
      >
        {done ? "+" : failed ? "x" : "*"}{" "}
        <Text color={THEME.accent.ink}>{call.info.name}</Text>{" "}
        <Text dimColor>{call.summary}</Text>
      </Text>
      {call.result && <ToolResult call={call} />}
    </Box>
  );
}
function ToolResult({ call }: { call: ToolCallState }) {
  const result = call.result;
  if (!result) return null;
  const lines = resultLines(call.info.name, result);
  const shown = lines.slice(0, MAX_RESULT_LINES);
  const hidden = lines.length - shown.length;
  return (
    <Box flexDirection="column">
      {shown.map((line, i) => (
        <Text key={i} dimColor>
          {"  "}
          {line}
        </Text>
      ))}
      {hidden > 0 && (
        <Text dimColor>
          {"  … "}
          {hidden} more lines
        </Text>
      )}
    </Box>
  );
}
function summarizeToolArgs(args: Record<string, unknown>): string {
  if (typeof args.command === "string") return args.command;
  if (typeof args.path === "string") return args.path;
  if (Array.isArray(args.files)) {
    return args.files
      .map((file) => (file as { path?: unknown } | null)?.path)
      .filter((path): path is string => typeof path === "string")
      .join(", ");
  }
  return "";
}

export function resultLines(
  name: string,
  result: NonNullable<ToolCallState["result"]>,
): string[] {
  if (!result.ok) return result.error.split("\n").filter(Boolean);
  if (name === "read")
    return [`Read ${result.output.split("\n").filter(Boolean).length} lines`];
  if (name === "edit")
    return result.output ? [result.output] : ["Updated file"];
  return result.output.split("\n").filter((line) => line.trim().length > 0);
}
const MAX_RESULT_LINES = 8;
function Activity({ state }: { state: AppState }) {
  const active = !["idle", "completed"].includes(state.run.phase);
  return (
    <Box justifyContent="space-between" marginTop={1}>
      <Text dimColor>
        {active ? `· ${state.run.phase.replace(/_/g, " ")}` : "Ready"}
      </Text>
      <Text dimColor>
        {state.approval
          ? "permission needed"
          : "Enter send · Alt+Enter newline"}
      </Text>
    </Box>
  );
}
function Approval({
  approval,
}: {
  approval: NonNullable<AppState["approval"]>;
}) {
  return (
    <Box
      borderStyle="round"
      borderColor={THEME.border.ink}
      flexDirection="column"
      paddingX={1}
    >
      <Text color={THEME.warning.ink}>Permission required</Text>
      <Text dimColor>$ {approval.request.command}</Text>
      <Text>
        {["Allow once", "Allow for session", "Deny"].map((x, i) => (
          <Text
            key={x}
            color={
              i === approval.selected
                ? i === 2
                  ? THEME.error.ink
                  : THEME.success.ink
                : undefined
            }
          >
            {i === approval.selected ? `[${x}]` : ` ${x} `}{" "}
          </Text>
        ))}
      </Text>
      <Text dimColor>Enter confirm · arrows select · Esc deny</Text>
    </Box>
  );
}
function Composer({ state }: { state: AppState }) {
  const c = state.composer;
  const shown = c.text
    ? `${c.text.slice(0, c.cursor)}|${c.text.slice(c.cursor)}`
    : `|${c.placeholder}`;
  return (
    <Box flexDirection="column">
      <Text color={c.locked ? undefined : THEME.accent.ink}>
        {"> "}
        {shown}
      </Text>
    </Box>
  );
}
export function initialState(options: InkTuiOptions): AppState {
  return {
    ui: {
      showReasoning: options.reasoning ?? false,
    },
    session: {
      cwd: options.cwd ?? process.cwd(),
      model: options.model,
      effort: options.effort,
      watch: options.watch ?? false,
      recordPath: options.recordPath,
    },
    run: {
      phase: "idle",
      startedAt: Date.now(),
      usage: { inputTokens: 0, outputTokens: 0 },
      turns: 0,
    },
    transcript: [],
    composer: {
      text: "",
      cursor: 0,
      locked: false,
      placeholder: "Message Morse...",
    },
    approval: null,
  };
}
export function reduce(s: AppState, e: AgentEvent): AppState {
  switch (e.type) {
    case "run_start":
      return {
        ...s,
        run: {
          ...s.run,
          phase: "thinking",
          startedAt: Date.now(),
          activeToolId: undefined,
          currentAssistantId: undefined,
          currentReasoningId: undefined,
        },
      };
    case "user_message":
      return {
        ...s,
        transcript: [
          ...s.transcript,
          { id: id(), kind: "user", text: e.text, ts: Date.now() },
        ],
      };
    case "reasoning_delta": {
      const next = finalizeAssistant(s);
      const currentId = next.run.currentReasoningId;
      if (currentId)
        return {
          ...appendText(next, currentId, e.text),
          run: { ...next.run, phase: "thinking" },
        };
      const itemId = id();
      return appendItem(
        {
          ...next,
          run: { ...next.run, phase: "thinking", currentReasoningId: itemId },
        },
        {
          id: itemId,
          kind: "reasoning",
          text: e.text,
          streaming: true,
          ts: Date.now(),
        },
      );
    }
    case "assistant_text_delta": {
      const next = finalizeReasoning(s);
      const currentId = next.run.currentAssistantId;
      if (currentId)
        return {
          ...appendText(next, currentId, e.text),
          run: { ...next.run, phase: "streaming" },
        };
      const itemId = id();
      return {
        ...appendItem(next, {
          id: itemId,
          kind: "assistant",
          text: e.text,
          streaming: true,
          ts: Date.now(),
        }),
        run: { ...next.run, phase: "streaming", currentAssistantId: itemId },
      };
    }
    case "tool_call": {
      const next = finalizeStreaming(s);
      const call: ToolCallState = {
        id: id(),
        info: e.call,
        summary: summarizeToolArgs(e.call.args),
        phase: "running",
        startedAt: Date.now(),
      };
      return {
        ...appendItem(next, { id: id(), kind: "tool", call, ts: Date.now() }),
        run: { ...next.run, phase: "tool_running", activeToolId: call.id },
      };
    }
    case "tool_result":
      return {
        ...s,
        transcript: s.transcript.map((x) =>
          x.kind === "tool" && x.call.id === s.run.activeToolId
            ? {
                ...x,
                call: {
                  ...x.call,
                  phase: e.result.ok ? "done" : "failed",
                  result: e.result,
                },
              }
            : x,
        ),
        run: { ...s.run, phase: "thinking", activeToolId: undefined },
      };
    case "usage":
      return {
        ...s,
        run: {
          ...s.run,
          turns: s.run.turns + 1,
          usage: {
            inputTokens: s.run.usage.inputTokens + e.usage.inputTokens,
            outputTokens: s.run.usage.outputTokens + e.usage.outputTokens,
          },
        },
      };
    case "compaction":
      return appendItem(
        { ...s, run: { ...s.run, phase: "compacting" } },
        {
          id: id(),
          kind: "system",
          variant: "compaction",
          text: `Compacted ${e.removed} older item${e.removed === 1 ? "" : "s"}.`,
          ts: Date.now(),
        },
      );
    case "run_complete": {
      const next = finalizeStreaming(s);
      return {
        ...appendItem(next, {
          id: id(),
          kind: "run_summary",
          stopReason: e.stopReason,
          usage: e.usage,
          durationMs: e.durationMs,
          model: e.model,
          contextPercent: e.contextPercent,
          turns: s.run.turns,
          ts: Date.now(),
        }),
        run: {
          ...next.run,
          phase: "completed",
          activeToolId: undefined,
          currentAssistantId: undefined,
          currentReasoningId: undefined,
        },
      };
    }
    default: {
      const exhaustive: never = e;
      return exhaustive;
    }
  }
}
function appendItem(s: AppState, item: TranscriptItem): AppState {
  return { ...s, transcript: [...s.transcript, item] };
}
function appendText(s: AppState, itemId: string, text: string): AppState {
  return {
    ...s,
    transcript: s.transcript.map((x) =>
      x.id === itemId && (x.kind === "assistant" || x.kind === "reasoning")
        ? { ...x, text: x.text + text }
        : x,
    ),
  };
}
function finalizeAssistant(s: AppState): AppState {
  const itemId = s.run.currentAssistantId;
  if (!itemId) return s;
  return {
    ...markStreamingDone(s, itemId),
    run: { ...s.run, currentAssistantId: undefined },
  };
}
function finalizeReasoning(s: AppState): AppState {
  const itemId = s.run.currentReasoningId;
  if (!itemId) return s;
  return {
    ...markStreamingDone(s, itemId),
    run: { ...s.run, currentReasoningId: undefined },
  };
}
function finalizeStreaming(s: AppState): AppState {
  return finalizeAssistant(finalizeReasoning(s));
}
function markStreamingDone(s: AppState, itemId: string): AppState {
  return {
    ...s,
    transcript: s.transcript.map((x) =>
      x.id === itemId && (x.kind === "assistant" || x.kind === "reasoning")
        ? { ...x, streaming: false }
        : x,
    ),
  };
}
function notice(
  s: AppState,
  text: string,
  variant: "error" | "warn",
): AppState {
  return {
    ...s,
    transcript: [
      ...s.transcript,
      { id: id(), kind: "system", variant, text, ts: Date.now() },
    ],
    run: { ...s.run, phase: "error" },
  };
}
function id(): string {
  return Math.random().toString(36).slice(2);
}
