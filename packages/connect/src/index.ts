export { createConnectManager } from "./manager";
export { createConnectModelProvider } from "./model-provider";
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
  AgentSelection,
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
