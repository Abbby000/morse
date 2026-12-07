import type { OpaqueReasoning, ToolCall, Usage } from "../agent/types.ts";
import type { ModelProvider, TurnOutput, TurnRequest } from "../ports/model.ts";

/** One predetermined model turn. No network, credentials or API key required. */
export type ScriptedTurn = {
  readonly text?: string;
  readonly reasoning?: string;
  readonly calls?: readonly ToolCall[];
  readonly continuation?: readonly OpaqueReasoning[];
  readonly usage?: Usage;
  /** Emit text and reasoning in chunks of this many characters. */
  readonly chunkSize?: number;
  /** Reject this turn instead of returning an output, to simulate a stream dying. */
  readonly failure?: Error;
  /**
   * Reject this turn this many times before serving it. The cursor stays on
   * this step, so a retry meets the same turn instead of the next one.
   * The rejection uses `failure` when set. A turn with `failure` and no
   * `failTimes` is consumed by its one rejection, as before.
   */
  readonly failTimes?: number;
};

/** A ModelProvider that consumes a fixed script and records what happened. */
export type ScriptedProvider = ModelProvider & {
  readonly requests: () => readonly TurnRequest[];
  readonly outputs: () => readonly TurnOutput[];
  readonly remaining: () => number;
  /** Throw while scripted turns remain unserved. */
  readonly assertServed: () => void;
};

export function scriptedProvider(
  script: readonly ScriptedTurn[],
): ScriptedProvider {
  const steps = [...script];
  const failuresLeft = steps.map((step) => step.failTimes ?? 0);
  const requests: TurnRequest[] = [];
  const outputs: TurnOutput[] = [];
  let cursor = 0;

  const emit = (
    request: TurnRequest,
    kind: "text" | "reasoning",
    value: string,
    chunkSize: number | undefined,
  ): void => {
    if (value === "") return;
    const size = chunkSize ?? Math.max(1, value.length);
    for (let i = 0; i < value.length; i += size) {
      request.onDelta({ kind, text: value.slice(i, i + size) });
    }
  };

  return {
    requests: () => requests,
    outputs: () => outputs,
    remaining: () => steps.length - cursor,
    assertServed: () => {
      const left = steps.length - cursor;
      if (left > 0) {
        throw new Error(
          `scripted provider: ${left} unserved turn${left === 1 ? "" : "s"} remain`,
        );
      }
    },
    async streamTurn(request: TurnRequest): Promise<TurnOutput> {
      requests.push(request);
      const step = steps[cursor];
      if (step === undefined) {
        throw new Error(`scripted provider: no turn at index ${cursor}`);
      }
      const left = failuresLeft[cursor] ?? 0;
      if (left > 0) {
        failuresLeft[cursor] = left - 1;
        throw step.failure ?? new Error("scripted provider: scripted failure");
      }
      cursor += 1;
      if (step.failure !== undefined && (step.failTimes ?? 0) <= 0) {
        throw step.failure;
      }

      emit(request, "reasoning", step.reasoning ?? "", step.chunkSize);
      emit(request, "text", step.text ?? "", step.chunkSize);
      const output: TurnOutput = {
        text: step.text ?? "",
        calls: step.calls ?? [],
        continuation: step.continuation ?? [],
        usage: step.usage ?? { inputTokens: 0, outputTokens: 0 },
      };
      outputs.push(output);
      return output;
    },
  };
}
