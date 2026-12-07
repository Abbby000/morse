import type {
  ConnectCatalogPort,
  ConnectCommandPort,
  ConnectView,
} from "@morse/connect";

export type {
  AgentSelection,
  ConnectCredentialRef,
  ConnectKeyView,
  ConnectModelView,
  ConnectProviderView,
  ConnectView,
  RemoteDeps,
} from "@morse/connect";
export type { SessionCheckpointRef } from "@morse/core";

/** The TUI needs catalog reads and connect commands, not host lifecycle. */
export type ConnectBridge = Pick<
  ConnectCatalogPort,
  "view" | "providers" | "resolveProvider" | "agentSelection" | "remoteDeps"
> &
  Pick<
    ConnectCommandPort,
    | "addKey"
    | "loginChatGpt"
    | "removeKey"
    | "selectKey"
    | "refresh"
    | "use"
    | "useCodex"
    | "useCodexModel"
    | "setEffort"
    | "exportCredentialRef"
    | "importCredentialRef"
  >;
