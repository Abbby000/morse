import type { AccountId, KeyId, ModelInfo, ProviderId } from "@morse/core";

export const CONNECT_PROVIDER_IDS = [
  "chatgpt",
  "google",
  "openrouter",
  "claude",
  "openai",
  "deepseek",
  "mistral",
  "groq",
  "xai",
  "opencode",
] as const;

export type ConnectProviderId = (typeof CONNECT_PROVIDER_IDS)[number];

export type ProviderProtocol =
  | "openai-chat"
  | "anthropic-messages"
  | "gemini-generate-content"
  | "opencode-server"
  | "opencode-hybrid";

export type AuthStyle = "bearer" | "x-api-key" | "google-api-key";

export type ModelRef = string & { readonly __modelRef: unique symbol };

export type DiscoveredModel = {
  readonly externalId: string;
  readonly displayName: string;
  readonly contextWindow: number;
  readonly reasoningLevels: readonly string[];
  readonly priority: number;
  readonly supportedInApi: boolean;
};

export type AgentSelection = {
  readonly backend: "codex" | "connect";
  readonly modelRef: string | null;
  readonly keyId: string | null;
  readonly effort: string | null;
  readonly updatedAt: number;
};

export const DECISION_SCOPE_KINDS = ["repo", "path", "content"] as const;

export type DecisionScopeKind = (typeof DECISION_SCOPE_KINDS)[number];

export const DECISION_STATUSES = [
  "proposed",
  "accepted",
  "superseded",
] as const;

export type DecisionStatus = (typeof DECISION_STATUSES)[number];

export const DECISION_EDGE_KINDS = [
  "follows",
  "supersedes",
  "contradicts",
] as const;

export type DecisionEdgeKind = (typeof DECISION_EDGE_KINDS)[number];

export type DecisionScope = {
  readonly kind: DecisionScopeKind;
  readonly value: string;
};

export type DecisionInput = {
  readonly id: string;
  readonly scopeKind: DecisionScopeKind;
  readonly scopeValue: string;
  readonly decision: string;
  readonly rationale: string;
  readonly evidence: string;
  readonly createdAt: string;
  readonly status?: DecisionStatus;
  readonly confidence?: number;
  readonly sessionId?: string;
  readonly checkpointId?: string;
  readonly contentHash?: string;
};

export type DecisionEdgeInput = {
  readonly parentId: string;
  readonly childId: string;
  readonly kind?: DecisionEdgeKind;
  readonly createdAt?: string;
};

export type DecisionQuery = {
  readonly scope?: DecisionScope;
  readonly contentHash?: string;
  readonly sessionId?: string;
  readonly checkpointId?: string;
  readonly status?: DecisionStatus;
  readonly limit?: number;
};

export type AgentActionInput = {
  readonly id: string;
  readonly action: string;
  readonly scopeKind: DecisionScopeKind;
  readonly scopeValue: string;
  readonly evidence: string;
  readonly createdAt: string;
  readonly sessionId?: string;
  readonly checkpointId?: string;
  readonly contentHash?: string;
  readonly decisionId?: string;
};

export function isConnectProviderId(value: string): value is ConnectProviderId {
  return (CONNECT_PROVIDER_IDS as readonly string[]).includes(value);
}

export function providerIdOf(raw: string): ProviderId {
  const id = raw.trim().toLowerCase();
  if (!isConnectProviderId(id)) {
    throw new Error(`unknown provider "${raw}"`);
  }
  return id as ProviderId;
}

export function keyIdOf(raw: string): KeyId {
  if (!/^key_[a-zA-Z0-9_-]+$/.test(raw)) {
    throw new Error(`invalid key id "${raw}"`);
  }
  return raw as KeyId;
}

export function accountIdOf(keyId: KeyId): AccountId {
  return `connect:${keyId}` as AccountId;
}

export function modelRefOf(provider: ProviderId, externalId: string): ModelRef {
  const id = externalId.trim();
  if (id === "") throw new Error("model id must not be empty");
  return `${provider}/${id}` as ModelRef;
}

export function parseModelRef(raw: string): {
  providerId: ProviderId;
  externalId: string;
} {
  const separator = raw.indexOf("/");
  if (separator === -1) {
    throw new Error(`model must be provider/model, got "${raw}"`);
  }
  const provider = raw.slice(0, separator);
  const externalId = raw.slice(separator + 1);
  return {
    providerId: providerIdOf(provider),
    externalId,
  };
}

export function toModelInfo(ref: ModelRef, model: DiscoveredModel): ModelInfo {
  return {
    slug: ref,
    displayName: model.displayName,
    contextWindow: model.contextWindow,
    autoCompactTokenLimit: null,
    baseInstructions: "",
    reasoningLevels: model.reasoningLevels,
    priority: model.priority,
    supportedInApi: model.supportedInApi,
  };
}
