import type { Deps, SessionStore } from "@morse/core";
import type {
  AgentActionInput,
  AgentSelection,
  DecisionEdgeInput,
  DecisionInput,
  DecisionQuery,
  DecisionScope,
} from "./domain";
import type { ActionRow, DecisionEdgeRow, DecisionRow } from "./store";
import type { ProviderDefinition } from "./protocols";
import type { RouteSelector, StableProvider } from "./model-adapter";

export type { AgentSelection } from "./domain";
export type RemoteDeps = Pick<Deps, "model" | "credentials" | "models">;

export type ConnectProviderView = {
  readonly id: string;
  readonly label: string;
  readonly keyHelpUrl: string;
  readonly keyOptional: boolean;
};

export type ConnectKeyView = {
  readonly id: string;
  readonly providerId: string;
  readonly label: string;
  readonly masked: string;
  readonly lastUsedAt: number | null;
  readonly lastAuthErrorAt: number | null;
  readonly disabled: boolean;
};

export type ConnectModelView = {
  readonly ref: string;
  readonly providerId: string;
  readonly displayName: string;
  readonly contextWindow: number;
  readonly reasoningLevels: readonly string[];
  readonly active: boolean;
};

export type ConnectView = {
  readonly backend: "codex" | "connect";
  readonly activeModelRef: string | null;
  readonly activeModelLabel: string | null;
  readonly activeKeyId: string | null;
  readonly effort: string | null;
  readonly keys: readonly ConnectKeyView[];
  readonly models: readonly ConnectModelView[];
};

/**
 * Shadow routing experiment for the stable provider. The candidate selection
 * runs beside the real route and its picks are recorded, but the real route
 * still executes. Off unless `enabled` is true.
 */
export type ShadowRoutingOptions = {
  readonly candidate: RouteSelector;
  readonly enabled?: boolean;
};

export type ConnectManagerOptions = {
  readonly dataDir?: string;
  readonly masterKeyEnv?: string;
  readonly baseUrls?: Partial<Record<string, string>>;
  readonly now?: () => number;
  readonly shadow?: ShadowRoutingOptions;
};

export type ConnectCredentialRef = {
  readonly kind: "connect-key-ref";
  readonly providerId: string;
  readonly keyId: string;
  readonly label: string;
  readonly fingerprint: string;
  readonly createdAt: number;
};

export type DecisionRecall = {
  readonly decisions: readonly DecisionRow[];
  readonly edges: readonly DecisionEdgeRow[];
  readonly actions: readonly ActionRow[];
};

export type DecisionToolSession = {
  readonly sessionId: string;
  readonly checkpointId?: () => string | undefined;
};

export type DecisionStore = {
  readonly save: (input: DecisionInput) => DecisionRow;
  readonly list: (query: DecisionQuery) => readonly DecisionRow[];
  readonly listForScope: (scope: DecisionScope) => readonly DecisionRow[];
  readonly addEdge: (input: DecisionEdgeInput) => void;
  readonly listEdges: (parentId: string) => readonly DecisionEdgeRow[];
  readonly listEdgesForScope: (
    scope: DecisionScope,
  ) => readonly DecisionEdgeRow[];
  readonly recall: (query: DecisionQuery) => DecisionRecall;
  readonly saveAction: (input: AgentActionInput) => ActionRow;
  readonly listActions: (query: DecisionQuery) => readonly ActionRow[];
  readonly linkAction: (input: {
    readonly actionId: string;
    readonly decisionId: string;
    readonly createdAt?: string;
  }) => void;
  readonly linkCheckpoint: (sessionId: string, checkpointId: string) => void;
  readonly context: (query: DecisionQuery) => string;
};

/** Reads provider and model state. No mutation lives on this port. */
export interface ConnectCatalogPort {
  readonly view: () => Promise<ConnectView>;
  readonly providers: () => readonly ConnectProviderView[];
  readonly resolveProvider: (raw: string) => ConnectProviderView | undefined;
  readonly agentSelection: () => AgentSelection;
  readonly definitionFor: (providerId: string) => ProviderDefinition;
  readonly stableProvider: () => StableProvider;
  readonly remoteDeps: () => RemoteDeps | undefined;
}

/** Changes keys, models, and routing. */
export interface ConnectCommandPort {
  readonly addKey: (input: {
    provider: string;
    secret: string;
    label?: string;
  }) => Promise<ConnectView>;
  readonly removeKey: (id: string) => Promise<ConnectView>;
  readonly selectKey: (id: string) => Promise<ConnectView>;
  readonly refresh: (provider?: string) => Promise<ConnectView>;
  readonly use: (ref: string) => Promise<ConnectView>;
  readonly useCodex: () => Promise<ConnectView>;
  readonly useCodexModel: (ref: string) => Promise<ConnectView>;
  readonly setEffort: (effort: string | undefined) => Promise<ConnectView>;
  readonly loginChatGpt: (
    secret: string,
    label?: string,
  ) => Promise<ConnectView>;
  readonly exportCredentialRef: (id: string) => Promise<ConnectCredentialRef>;
  readonly importCredentialRef: (
    ref: ConnectCredentialRef,
  ) => Promise<ConnectView>;
}

/** Hosts session and decision state and owns shutdown. */
export interface ConnectHostPort {
  readonly sessionStore: () => SessionStore;
  readonly decisionStore: () => DecisionStore;
  readonly close: () => void;
}

export interface ConnectManager
  extends ConnectCatalogPort, ConnectCommandPort, ConnectHostPort {}
