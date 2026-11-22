import type { AgentEvent } from "@morse/core";
import { summarizeToolArgs } from "@morse/ui";
import type { ThemeMode } from "@morse/ui";
import type { AppState, ToolCallState, TranscriptItem } from "./types";

/** The parts of the terminal session that are not the agent. */
export type TuiConfig = {
  readonly model: string;
  readonly effort?: string | undefined;
  readonly cwd?: string | undefined;
  readonly watch?: boolean | undefined;
  readonly recordPath?: string | undefined;
  readonly reasoning?: boolean | undefined;
  readonly theme?: ThemeMode | "auto" | undefined;
};

export function initialState(config: TuiConfig): AppState {
  return {
    ui: {
      showReasoning: config.reasoning ?? false,
      theme: config.theme ?? "auto",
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
    composer: {
      text: "",
      cursor: 0,
      locked: false,
      placeholder: "Type a message…",
    },
    approval: null,
  };
}

export function reduce(state: AppState, event: AgentEvent): AppState {
  switch (event.type) {
    case "run_start":
      return {
        ...state,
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
    case "tool_call": {
      const next = settleText(finalizeStreaming(state));
      const call: ToolCallState = {
        id: id(),
        info: event.call,
        summary: summarizeToolArgs(event.call.name, event.call.args),
        phase: "running",
        startedAt: Date.now(),
      };
      return {
        ...next,
        live: [...next.live, { id: id(), kind: "tool", call, ts: Date.now() }],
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
          turns: state.run.turns + 1,
          usage: {
            inputTokens: state.run.usage.inputTokens + event.usage.inputTokens,
            outputTokens:
              state.run.usage.outputTokens + event.usage.outputTokens,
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
    case "run_complete": {
      const finalized = finalizeStreaming(state);
      return {
        ...finalized,
        settled: [
          ...settleItems(finalized.settled, finalized.live),
          {
            id: id(),
            kind: "run_summary",
            stopReason: event.stopReason,
            usage: event.usage,
            durationMs: event.durationMs,
            model: event.model,
            contextPercent: event.contextPercent,
            turns: finalized.run.turns,
            ts: Date.now(),
          },
        ],
        live: [],
        run: {
          ...finalized.run,
          phase: "completed",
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

/**
 * Moves the run in flight into the permanent transcript. Contiguous tool calls
 * become one group, which is the unit the transcript renders.
 */
export function settle(state: AppState): AppState {
  if (state.live.length === 0) return state;
  const finalized = finalizeStreaming(state);
  return {
    ...finalized,
    settled: settleItems(finalized.settled, finalized.live),
    live: [],
  };
}

/** A message from the session itself, kept after the live area is settled. */
export function notice(
  state: AppState,
  text: string,
  variant: "error" | "warn",
): AppState {
  const next = settle(state);
  return {
    ...next,
    settled: [
      ...next.settled,
      { id: id(), kind: "system", variant, text, ts: Date.now() },
    ],
    run: { ...next.run, phase: variant === "error" ? "error" : next.run.phase },
  };
}

export function setComposer(
  state: AppState,
  patch: Partial<AppState["composer"]>,
): AppState {
  return { ...state, composer: { ...state.composer, ...patch } };
}

/** A session-level line the human asked for, kept after the live area settles. */
export function statusLine(state: AppState, text: string): AppState {
  const next = settle(state);
  return {
    ...next,
    settled: [
      ...next.settled,
      { id: id(), kind: "system", variant: "info", text, ts: Date.now() },
    ],
  };
}

/** Collapses contiguous tool calls and leaves everything else in order. */
export function settleItems(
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
    if (item.kind === "tool") {
      bucket.push(item.call);
      continue;
    }
    flush();
    out.push(item);
  }
  flush();
  return out;
}

function applyToolResult(
  state: AppState,
  event: Extract<AgentEvent, { type: "tool_result" }>,
): AppState {
  const active = state.run.activeToolId;
  let matched = false;
  const live = state.live.map((item) => {
    if (item.kind !== "tool" || matched) return item;
    const matches =
      active === undefined
        ? item.call.info.name === event.call.name
        : item.call.id === active;
    if (!matches) return item;
    matched = true;
    return {
      ...item,
      call: {
        ...item.call,
        phase: event.result.ok ? ("done" as const) : ("failed" as const),
        finishedAt: Date.now(),
        result: event.result,
      },
    };
  });

  if (!matched) {
    const call: ToolCallState = {
      id: id(),
      info: event.call,
      summary: summarizeToolArgs(event.call.name, event.call.args),
      phase: event.result.ok ? "done" : "failed",
      startedAt: Date.now(),
      finishedAt: Date.now(),
      result: event.result,
    };
    live.push({ id: id(), kind: "tool", call, ts: Date.now() });
  }

  return {
    ...state,
    live,
    run: { ...state.run, phase: "thinking", activeToolId: undefined },
  };
}

function appendSettled(state: AppState, item: TranscriptItem): AppState {
  return { ...state, settled: [...state.settled, item] };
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
        item === last ? { ...item, text: item.text + text } : item,
      ),
    };
  }
  return {
    ...state,
    live: [
      ...state.live,
      { id: id(), kind, text, streaming: true, ts: Date.now() },
    ],
  };
}

/**
 * Moves text that is already complete into the permanent transcript while
 * leaving tool calls live, so later calls of the same intent can still group.
 */
function settleText(state: AppState): AppState {
  const tools = state.live.filter((item) => item.kind === "tool");
  const text = state.live.filter((item) => item.kind !== "tool");
  if (text.length === 0) return state;
  return { ...state, settled: [...state.settled, ...text], live: tools };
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
  return Math.random().toString(36).slice(2);
}
