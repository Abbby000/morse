export { createConnectManager } from "./connections/manager";
export { createStableProvider } from "./model-adapter";
export type {
  StableProvider,
  StableProviderOptions,
  StableRoute,
} from "./model-adapter";
export { connectDeps } from "./deps/host-deps";
export { stableConnectDeps } from "./deps/stable-deps";
export {
  createDecisionTools,
  trackDecisionSession,
  withDecisionContext,
} from "./decisions/decision-tools";
export type {
  DecisionContextOptions,
  DecisionToolOptions,
} from "./decisions/decision-tools";
export { DECISION_CONTEXT_LIMIT } from "./decisions/decision-context";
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
