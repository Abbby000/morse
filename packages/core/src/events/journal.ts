import type { TurnRequest } from "../ports/model";
import type {
  AgentEvent,
  ToolCallInfo,
  ToolResult,
  Usage,
} from "../agent/types";

export type ProviderDelta = Parameters<TurnRequest["onDelta"]>[0];
export type EventSink = (event: AgentEvent) => void;
export type RunCompleteDetail = Omit<
  Extract<AgentEvent, { type: "run_complete" }>,
  "type"
>;

export type Attempt = {
  readonly onDelta: (delta: ProviderDelta) => void;
  commit(): void;
  discard(): void;
};

export type RunJournal = {
  userMessage(text: string): void;
  runStart(): void;
  usage(usage: Usage): void;
  compaction(removed: number): void;
  checkpointFailed(error: string): void;
  toolCall(call: ToolCallInfo): void;
  toolResult(call: ToolCallInfo, result: ToolResult): void;
  runComplete(detail: RunCompleteDetail): void;
  attempt(): Attempt;
};

type AttemptState =
  { readonly kind: "open"; streamed: boolean } | { readonly kind: "settled" };

/**
 * One writer for agent events. Each provider call gets an attempt scope. A
 * discarded attempt that streamed anything emits a reset so consumers drop the
 * partial text before the retry replays it.
 */
export function createRunJournal(sink: EventSink | undefined): RunJournal {
  const emit = (event: AgentEvent): void => {
    sink?.(event);
  };

  return {
    userMessage(text) {
      emit({ type: "user_message", text });
    },
    runStart() {
      emit({ type: "run_start" });
    },
    usage(usage) {
      emit({ type: "usage", usage });
    },
    compaction(removed) {
      emit({ type: "compaction", removed });
    },
    checkpointFailed(error) {
      emit({ type: "checkpoint_failed", error });
    },
    toolCall(call) {
      emit({ type: "tool_call", call });
    },
    toolResult(call, result) {
      emit({ type: "tool_result", call, result });
    },
    runComplete(detail) {
      emit({ type: "run_complete", ...detail });
    },
    attempt() {
      let state: AttemptState = { kind: "open", streamed: false };
      return {
        onDelta(delta) {
          if (state.kind !== "open") return;
          state.streamed = true;
          if (delta.kind === "text") {
            emit({ type: "assistant_text_delta", text: delta.text });
          } else {
            emit({ type: "reasoning_delta", text: delta.text });
          }
        },
        commit() {
          if (state.kind !== "open") return;
          state = { kind: "settled" };
        },
        discard() {
          if (state.kind !== "open") return;
          const streamed = state.streamed;
          state = { kind: "settled" };
          if (streamed) emit({ type: "assistant_reset" });
        },
      };
    },
  };
}
