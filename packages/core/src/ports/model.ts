import type { TurnRequest, TurnOutput } from "../internal/provider";

/**
 * The model backend. Implemented today by the Codex Responses adapter; any
 * host that can turn a `TurnRequest` into a `TurnOutput` satisfies it.
 */
export interface ModelProvider {
  streamTurn(request: TurnRequest): Promise<TurnOutput>;
}
