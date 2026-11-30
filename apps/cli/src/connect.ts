import type { ConnectManager, ConnectView } from "@morse/connect";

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

export type ConnectBridge = Pick<
  ConnectManager,
  | "view"
  | "providers"
  | "resolveProvider"
  | "agentSelection"
  | "addKey"
  | "loginChatGpt"
  | "removeKey"
  | "selectKey"
  | "refresh"
  | "use"
  | "useCodex"
  | "setEffort"
  | "exportCredentialRef"
  | "importCredentialRef"
  | "remoteDeps"
> & {
  readonly useCodexModel?: (
    ref: string,
  ) => Promise<import("@morse/connect").ConnectView>;
};
