export { createConnectManager } from "./manager";
export { connectDeps } from "./host-deps";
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
  ConnectCredentialRef,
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
