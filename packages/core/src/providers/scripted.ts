import type { OpaqueReasoning, ToolCall, Usage } from "../internal/types.ts";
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
};

/** A ModelProvider that consumes a fixed script and records what happened. */
export type ScriptedProvider = ModelProvider & {
  readonly requests: () => readonly TurnRequest[];
  readonly outputs: () => readonly TurnOutput[];
  readonly remaining: () => number;
};

export function scriptedProvider(
  script: readonly ScriptedTurn[],
): ScriptedProvider {
  const steps = [...script];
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
    async streamTurn(request: TurnRequest): Promise<TurnOutput> {
      requests.push(request);
      const step = steps[cursor];
      if (step === undefined) {
        throw new Error(`scripted provider: no turn at index ${cursor}`);
      }
      cursor += 1;
      if (step.failure !== undefined) throw step.failure;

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
