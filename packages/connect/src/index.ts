export { createConnectManager } from "./manager";
export { createStableProvider } from "./model-adapter";
export type {
  StableProvider,
  StableProviderOptions,
  StableRoute,
} from "./model-adapter";
export { connectDeps } from "./host-deps";
export { stableConnectDeps } from "./stable-deps";
export {
  createDecisionTools,
  trackDecisionSession,
  withDecisionContext,
} from "./decision-tools";
export type {
  DecisionContextOptions,
  DecisionToolOptions,
} from "./decision-tools";
export { DECISION_CONTEXT_LIMIT } from "./decision-context";
export type {
  AgentActionInput,
  AgentSelection,
  ConnectProviderId,
  DecisionEdgeInput,
  DecisionEdgeKind,
  DecisionInput,
  DecisionQuery,
  DecisionScope,
  DecisionScopeKind,
  DecisionStatus,
  ProviderProtocol,
} from "./domain";
export type {
  ConnectCatalogPort,
  ConnectCommandPort,
  ConnectCredentialRef,
  ConnectHostPort,
  ConnectKeyView,
  ConnectManager,
  ConnectManagerOptions,
  ConnectModelView,
  ConnectProviderView,
  ConnectView,
  DecisionRecall,
  DecisionStore,
  RemoteDeps,
} from "./types";
export type { ProviderDefinition } from "./protocols";
