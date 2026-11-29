import type {
  AccountId,
  HistoryItem,
  OpaqueReasoning,
  ToolCall,
  Usage,
} from "../internal/types";
import type { ProviderRouting } from "./credentials";

export type ToolSchema = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

export type TurnRequest = {
  history: readonly HistoryItem[];
  model: { slug: string };
  effort: string;
  summaries: boolean;
  tools: readonly ToolSchema[];
  instructions: string;
  cacheKey: string;
  bearer: string;
  account: AccountId;
  signal: AbortSignal;
  /** Overrides the provider endpoint, used by offline tests. */
  baseUrl?: string;
  /** Replaces the stream-stall watchdog timeout, used by tests. */
  stallMs?: number;
  onDelta: (delta: { kind: "text" | "reasoning"; text: string }) => void;
} & ProviderRouting;

export type TurnOutput = {
  text: string;
  calls: readonly ToolCall[];
  continuation: readonly OpaqueReasoning[];
  usage: Usage;
};

/** A model the host can select, independent of any provider wire format. */
export type ModelInfo = {
  slug: string;
  displayName: string;
  contextWindow: number;
  autoCompactTokenLimit: number | null;
  baseInstructions: string;
  reasoningLevels: readonly string[];
  priority: number;
  supportedInApi: boolean;
};

/** The model backend. The Codex adapter implements it today. */
export interface ModelProvider {
  streamTurn(request: TurnRequest): Promise<TurnOutput>;
}

/** Loads the model catalog used to choose a model and a context budget. */
export interface ModelCatalog {
  list(): Promise<readonly ModelInfo[]>;
}
