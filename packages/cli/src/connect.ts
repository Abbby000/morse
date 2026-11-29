import type { Deps, SessionCheckpointRef } from "@morse/core";
import type { ConnectCredentialRef } from "@morse/connect";

export type RemoteDeps = Pick<Deps, "model" | "credentials" | "models">;
export type { SessionCheckpointRef };

export type ConnectProviderView = {
  readonly id: string;
  readonly label: string;
  readonly keyHelpUrl: string;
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

export type AgentSelection = {
  readonly backend: "codex" | "connect";
  readonly modelRef: string | null;
  readonly keyId: string | null;
  readonly effort: string | null;
  readonly updatedAt: number;
};

export interface ConnectBridge {
  view(): Promise<ConnectView>;
  providers(): readonly ConnectProviderView[];
  resolveProvider(raw: string): ConnectProviderView | undefined;
  agentSelection(): AgentSelection;
  addKey(input: {
    provider: string;
    secret: string;
    label?: string;
  }): Promise<ConnectView>;
  loginChatGpt(secret: string, label?: string): Promise<ConnectView>;
  removeKey(id: string): Promise<ConnectView>;
  selectKey(id: string): Promise<ConnectView>;
  refresh(provider?: string): Promise<ConnectView>;
  use(ref: string): Promise<ConnectView>;
  useCodex(): Promise<ConnectView>;
  setEffort(effort: string | undefined): Promise<ConnectView>;
  exportCredentialRef(id: string): Promise<ConnectCredentialRef>;
  importCredentialRef(ref: ConnectCredentialRef): Promise<ConnectView>;
  remoteDeps(): RemoteDeps | undefined;
}
