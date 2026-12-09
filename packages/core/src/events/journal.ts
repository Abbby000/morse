import type { TurnRequest } from "../ports/model";
import type {
  AgentEvent,
  ToolCallInfo,
  ToolResult,
  Usage,
  UsagePurpose,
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

export type SerializedMutation<T> = {
  readonly sequence: number;
  readonly value: T;
};

export type RunJournal = {
  userMessage(text: string): void;
  runStart(): void;
  usage(usage: Usage, purpose?: UsagePurpose): void;
  compaction(removed: number): void;
  checkpointFailed(error: string): void;
  toolCall(call: ToolCallInfo): void;
  toolResult(call: ToolCallInfo, result: ToolResult): void;
  runComplete(detail: RunCompleteDetail): void;
  attempt(): Attempt;
  /**
   * Runs `task` serialized per entity: mutations to one entity execute in
   * call order and carry a rising sequence number for that entity.
   * Mutations to different entities never wait for each other.
   */
  mutation<T>(
    entity: string,
    task: () => Promise<T>,
  ): Promise<SerializedMutation<T>>;
  /** The last sequence handed out for `entity`, or 0 if none yet. */
  sequence(entity: string): number;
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
  const queues = new Map<string, Promise<unknown>>();
  const sequences = new Map<string, number>();

  return {
    userMessage(text) {
      emit({ type: "user_message", text });
    },
    runStart() {
      emit({ type: "run_start" });
    },
    usage(usage, purpose) {
      emit({
        type: "usage",
        usage,
        ...(purpose === undefined ? {} : { purpose }),
      });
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
    mutation(entity, task) {
      const sequence = (sequences.get(entity) ?? 0) + 1;
      sequences.set(entity, sequence);
      const previous = queues.get(entity) ?? Promise.resolve();
      const run = previous
        .catch(() => undefined)
        .then(task)
        .then((value) => ({ sequence, value }));
      queues.set(
        entity,
        run.catch(() => undefined),
      );
      return run;
    },
    sequence(entity) {
      return sequences.get(entity) ?? 0;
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
