import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import { MorseError } from "@morse/core/errors";
import type {
  Credential,
  ModelInfo,
  ProviderId,
  SessionStore,
  TurnRequest,
  TurnOutput,
} from "@morse/core";
import { createStableProvider } from "../model-adapter";
import type { StableProvider } from "../model-adapter";
import {
  fingerprint,
  loadMasterKey,
  open,
  seal,
  type MasterKey,
} from "./crypto";
import {
  accountIdOf,
  keyIdOf,
  modelRefOf,
  parseModelRef,
  providerIdOf,
  toModelInfo,
  type DiscoveredModel,
} from "../domain";
import { adapterFor } from "../protocols";
import type { ProviderDefinition } from "../protocols/types";
import {
  definitionById,
  definitions,
  providerViews,
  resolveProvider,
  type ProviderView,
} from "./registry";
import { ConnectStore, type KeyRow, type ModelRow } from "../store";
import type {
  AgentSelection,
  ConnectCredentialRef,
  ConnectKeyView,
  ConnectManager,
  DecisionStore,
  ConnectManagerOptions,
  ConnectModelView,
  ConnectView,
  RemoteDeps,
  ShadowRoutingOptions,
} from "../types";

const COOLDOWN_MS = 5 * 60_000;

function fail(message: string): never {
  throw new MorseError("provider", message);
}

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function parsedLevels(raw: string): readonly string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is string => typeof value === "string");
  } catch {
    return [];
  }
}

function discoveredOf(row: ModelRow): DiscoveredModel {
  return {
    externalId: row.externalId,
    displayName: row.displayName,
    contextWindow: row.contextWindow,
    reasoningLevels: parsedLevels(row.reasoningLevels),
    priority: row.priority,
    supportedInApi: row.supportedInApi,
  };
}

function mask(secret: string): string {
  return secret.length <= 4 ? "••••" : `••••${secret.slice(-4)}`;
}

export function createConnectManager(
  options: ConnectManagerOptions = {},
): ConnectManager {
  return new ConnectManagerImpl(options);
}

class ConnectManagerImpl implements ConnectManager {
  private readonly store: ConnectStore;
  private readonly master: MasterKey;
  private readonly dataDir: string;
  private readonly baseUrls: Partial<Record<string, string>>;
  private readonly now: () => number;
  private readonly shadow: ShadowRoutingOptions | undefined;
  private readonly cooldown = new Map<string, number>();
  private readonly remote: RemoteDeps;
  private selection: AgentSelection;
  private tail: Promise<unknown> = Promise.resolve();

  constructor(options: ConnectManagerOptions) {
    this.dataDir = options.dataDir ?? join(homedir(), ".morse");
    this.baseUrls = options.baseUrls ?? {};
    this.now = options.now ?? Date.now;
    this.shadow = options.shadow;
    this.master = loadMasterKey({
      dataDir: this.dataDir,
      masterKeyEnv: options.masterKeyEnv,
    });
    this.store = new ConnectStore(this.dataDir);
    this.selection = this.readSelection();
    this.remote = {
      model: { streamTurn: (request) => this.streamTurn(request) },
      credentials: {
        access: () => Promise.resolve(this.access()),
        invalidate: () => Promise.resolve(this.invalidate()),
      },
      models: { list: () => Promise.resolve(this.catalog()) },
    };
  }

  close(): void {
    this.store.close();
  }

  sessionStore(): SessionStore {
    return this.store.sessionStore();
  }

  decisionStore(): DecisionStore {
    return this.store.decisionStore();
  }

  providers(): readonly ProviderView[] {
    return providerViews();
  }

  resolveProvider(raw: string): ProviderView | undefined {
    try {
      const definition = resolveProvider(raw, this.baseUrls);
      return {
        id: String(definition.id),
        label: definition.label,
        keyHelpUrl: definition.keyHelpUrl,
        keyOptional: definition.defaultSecret !== undefined,
      };
    } catch {
      return undefined;
    }
  }

  agentSelection(): AgentSelection {
    return this.selection;
  }

  remoteDeps(): RemoteDeps | undefined {
    return this.selection.backend === "connect" ? this.remote : undefined;
  }

  async view(): Promise<ConnectView> {
    return this.serialize(() => this.buildView());
  }

  async loginChatGpt(secret: string, label?: string): Promise<ConnectView> {
    return this.addKey({
      provider: "chatgpt",
      secret,
      label: label ?? "ChatGPT login",
    });
  }

  async addKey(input: {
    provider: string;
    secret: string;
    label?: string;
  }): Promise<ConnectView> {
    return this.serialize(async () => {
      const definition = this.definitionFor(input.provider);
      const secret = input.secret.trim() || definition.defaultSecret || "";
      if (secret === "") fail("API key must not be empty");
      const row = this.store.upsertKey({
        id: `key_${randomUUID().replaceAll("-", "")}`,
        providerId: String(definition.id),
        label: input.label?.trim() || `${definition.label} key`,
        fingerprint: fingerprint(secret, this.master),
        sealed: seal(secret, this.master),
        keyVersion: this.master.version,
        createdAt: this.now(),
      });
      this.cooldown.delete(row.id);
      const definitionWithKey = await this.refreshDefinition(
        definition,
        row.id,
      );
      if (!definitionWithKey) {
        fail(`${definition.label} rejected the key or returned no models`);
      }
      this.refreshSelection();
      return this.buildView();
    });
  }

  async removeKey(id: string): Promise<ConnectView> {
    return this.serialize(() => {
      const keyId = this.keyId(id);
      const row = this.store.keyById(keyId);
      if (row === undefined) fail(`unknown key "${id}"`);
      this.store.removeKey(keyId);
      this.cooldown.delete(keyId);
      const remaining = this.store.keysForProvider(row.providerId);
      const state = this.store.getState();
      const activeRef = state.modelRef ?? "";
      if (
        activeRef.startsWith(`${row.providerId}/`) &&
        remaining.length === 0
      ) {
        this.store.removeModelsForProvider(row.providerId);
        this.store.setState(
          { modelRef: null, keyId: null, backend: "codex" },
          this.now(),
        );
      } else if (state.keyId === keyId) {
        const next = this.pickKey(row.providerId, undefined);
        this.store.setState({ keyId: next?.id ?? null }, this.now());
      }
      this.refreshSelection();
      return this.buildView();
    });
  }

  async exportCredentialRef(id: string): Promise<ConnectCredentialRef> {
    return this.serialize(() => {
      const row = this.store.keyById(this.keyId(id));
      if (row === undefined) fail(`unknown key "${id}"`);
      return {
        kind: "connect-key-ref",
        providerId: row.providerId,
        keyId: row.id,
        label: row.label,
        fingerprint: row.fingerprint,
        createdAt: row.createdAt,
      };
    });
  }

  async importCredentialRef(ref: ConnectCredentialRef): Promise<ConnectView> {
    return this.serialize(() => {
      if (ref.kind !== "connect-key-ref") fail("unsupported credential ref");
      const row = this.store.keyById(ref.keyId);
      if (row === undefined) fail(`unknown key "${ref.keyId}"`);
      if (row.providerId !== ref.providerId) {
        fail(
          `key "${ref.keyId}" belongs to ${row.providerId}, not ${ref.providerId}`,
        );
      }
      return this.buildView();
    });
  }

  async selectKey(id: string): Promise<ConnectView> {
    return this.serialize(() => {
      const keyId = this.keyId(id);
      const row = this.store.keyById(keyId);
      if (row === undefined) fail(`unknown key "${id}"`);
      if (!this.isHealthy(row)) fail(`key "${id}" is cooling down`);
      const state = this.store.getState();
      if (state.backend === "connect" && state.modelRef !== null) {
        const provider = String(parseModelRef(state.modelRef).providerId);
        if (provider !== row.providerId) {
          fail(`key "${id}" belongs to ${row.providerId}, not ${provider}`);
        }
      }
      this.store.setState({ keyId }, this.now());
      this.refreshSelection();
      return this.buildView();
    });
  }

  async refresh(provider?: string): Promise<ConnectView> {
    return this.serialize(async () => {
      const targets =
        provider === undefined
          ? definitions(this.baseUrls).filter(
              (definition) =>
                this.store.keysForProvider(String(definition.id)).length > 0,
            )
          : [this.definitionFor(provider)];
      if (targets.length === 0) return this.buildView();
      const results = await Promise.allSettled(
        targets.map((definition) => this.refreshDefinition(definition)),
      );
      const failures = results.filter(
        (result): result is PromiseRejectedResult =>
          result.status === "rejected",
      );
      if (failures.length === targets.length) {
        throw failures[0]?.reason ?? new Error("model refresh failed");
      }
      this.refreshSelection();
      return this.buildView();
    });
  }

  async use(ref: string): Promise<ConnectView> {
    return this.serialize(() => {
      const parsed = parseModelRef(ref.trim());
      const row = this.store.modelByRef(ref.trim());
      if (row === undefined) fail(`unknown model "${ref}"`);
      const key = this.pickKey(String(parsed.providerId), undefined);
      if (key === undefined) {
        fail(
          `add a ${String(parsed.providerId)} key before selecting this model`,
        );
      }
      this.store.setState(
        {
          backend: "connect",
          modelRef: ref.trim(),
          keyId: key.id,
        },
        this.now(),
      );
      this.refreshSelection();
      return this.buildView();
    });
  }

  async useCodex(): Promise<ConnectView> {
    return this.serialize(() => {
      this.store.setState(
        { backend: "codex", modelRef: null, keyId: null },
        this.now(),
      );
      this.refreshSelection();
      return this.buildView();
    });
  }

  async useCodexModel(ref: string): Promise<ConnectView> {
    return this.serialize(() => {
      const trimmed = ref.trim();
      const slug = trimmed.startsWith("codex/")
        ? trimmed.slice("codex/".length)
        : "";
      if (slug === "") fail(`invalid Codex model "${ref}"`);
      this.store.setState(
        { backend: "codex", modelRef: trimmed, keyId: null },
        this.now(),
      );
      this.refreshSelection();
      return this.buildView();
    });
  }

  async setEffort(effort: string | undefined): Promise<ConnectView> {
    return this.serialize(() => {
      if (
        effort !== undefined &&
        effort !== "low" &&
        effort !== "medium" &&
        effort !== "high"
      ) {
        fail(`unknown effort "${effort}". Use low, medium, or high.`);
      }
      this.store.setState({ effort: effort ?? null }, this.now());
      this.refreshSelection();
      return this.buildView();
    });
  }

  private serialize<T>(run: () => T | Promise<T>): Promise<T> {
    const next = this.tail.then(run, run);
    this.tail = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  definitionFor(providerId: string): ProviderDefinition {
    return resolveProvider(providerId, this.baseUrls);
  }

  stableProvider(): StableProvider {
    return createStableProvider({
      definitions: definitions(this.baseUrls),
      route: (request) => {
        if (this.agentSelection().backend !== "connect") return null;
        const parsed = parseModelRef(request.model.slug);
        const providerId = String(parsed.providerId);
        const row = this.store
          .listModels()
          .find(
            (candidate) =>
              candidate.providerId === providerId &&
              candidate.externalId === parsed.externalId,
          );
        if (row === undefined) return null;
        return {
          definition: this.definitionFor(providerId),
          model: discoveredOf(row),
          externalId: row.externalId,
          secret: this.access().bearer,
        };
      },
      secret: (definition) => {
        const key = this.pickKey(String(definition.id), undefined);
        if (key === undefined) return definition.defaultSecret ?? "";
        return open(
          { iv: key.iv, authTag: key.authTag, ciphertext: key.ciphertext },
          this.master,
        );
      },
      models: (definition, secret, signal) =>
        adapterFor(definition.protocol).fetchModels(definition, secret, signal),
      ...(this.shadow === undefined ? {} : { shadow: this.shadow }),
    });
  }

  private keyId(raw: string): string {
    try {
      return keyIdOf(raw);
    } catch (cause) {
      fail(errorText(cause));
    }
  }

  private readSelection(): AgentSelection {
    const row = this.store.getState();
    return {
      backend: row.backend === "connect" ? "connect" : "codex",
      modelRef: row.modelRef,
      keyId: row.keyId,
      effort: row.effort,
      updatedAt: row.updatedAt,
    };
  }

  private refreshSelection(): void {
    this.selection = this.readSelection();
  }

  private isHealthy(row: KeyRow): boolean {
    if (row.disabled) {
      const at = row.lastAuthErrorAt ?? 0;
      if (this.now() - at < COOLDOWN_MS) return false;
      this.store.clearAuthError(row.id);
    }
    const until = this.cooldown.get(row.id);
    return until === undefined || until <= this.now();
  }

  private pickKey(
    providerId: string,
    preferred: string | undefined,
  ): KeyRow | undefined {
    const rows = this.store
      .keysForProvider(providerId)
      .filter((row) => this.isHealthy(row));
    if (rows.length === 0) return undefined;
    if (preferred !== undefined) {
      const match = rows.find((row) => row.id === preferred);
      if (match !== undefined) return match;
    }
    const key = rows[0];
    if (key !== undefined && this.selection.keyId !== key.id) {
      this.store.setState({ keyId: key.id }, this.now());
      this.refreshSelection();
    }
    return key;
  }

  private async refreshDefinition(
    definition: ProviderDefinition,
    onlyKeyId?: string,
  ): Promise<boolean> {
    const providerId = String(definition.id);
    const rows =
      onlyKeyId === undefined
        ? this.store
            .keysForProvider(providerId)
            .filter((row) => this.isHealthy(row))
        : this.store
            .keysForProvider(providerId)
            .filter((row) => row.id === onlyKeyId);
    if (rows.length === 0) return false;
    const adapter = adapterFor(definition.protocol);
    let lastError: unknown = undefined;
    for (const row of rows) {
      try {
        const secret = open(
          {
            iv: row.iv,
            authTag: row.authTag,
            ciphertext: row.ciphertext,
          },
          this.master,
        );
        const models = await adapter.fetchModels(definition, secret);
        this.store.pruneAndUpsertModels(providerId, models, row.id, this.now());
        this.store.markKeyUsed(row.id, this.now());
        this.store.clearAuthError(row.id);
        this.cooldown.delete(row.id);
        return true;
      } catch (cause) {
        lastError = cause;
        if (cause instanceof MorseError && cause.kind === "auth") {
          this.cooldown.set(row.id, this.now() + COOLDOWN_MS);
          this.store.markAuthError(row.id, this.now());
        }
      }
    }
    if (lastError === undefined) lastError = new Error("no usable key");
    throw lastError;
  }

  private access(): Credential {
    const state = this.store.getState();
    if (state.backend !== "connect" || state.modelRef === null) {
      throw new MorseError("auth", "no connect model is active");
    }
    const parsed = parseModelRef(state.modelRef);
    const key = this.pickKey(
      String(parsed.providerId),
      state.keyId ?? undefined,
    );
    if (key === undefined) {
      throw new MorseError(
        "auth",
        `no usable ${String(parsed.providerId)} key; run /connect add ${String(parsed.providerId)}`,
      );
    }
    const secret = open(
      { iv: key.iv, authTag: key.authTag, ciphertext: key.ciphertext },
      this.master,
    );
    const keyId = keyIdOf(key.id);
    return {
      bearer: secret,
      account: accountIdOf(keyId),
      providerId: parsed.providerId,
      keyId,
    };
  }

  private invalidate(): void {
    const state = this.store.getState();
    if (state.keyId === null) return;
    this.cooldown.set(state.keyId, this.now() + COOLDOWN_MS);
    this.store.markAuthError(state.keyId, this.now());
    this.refreshSelection();
  }

  private catalog(): readonly ModelInfo[] {
    const state = this.store.getState();
    let rows = this.store.listModels();
    if (state.modelRef !== null) {
      const provider = parseModelRef(state.modelRef).providerId;
      const scoped = rows.filter((row) => row.providerId === String(provider));
      if (scoped.length > 0) rows = scoped;
    }
    const active = state.modelRef;
    return rows
      .map((row) => {
        const ref = modelRefOf(providerIdOf(row.providerId), row.externalId);
        const info = toModelInfo(ref, discoveredOf(row));
        return active === ref
          ? { ...info, priority: info.priority + 1_000_000 }
          : info;
      })
      .sort((left, right) => right.priority - left.priority);
  }

  private async streamTurn(request: TurnRequest): Promise<TurnOutput> {
    if (request.providerId === undefined || request.keyId === undefined) {
      throw new MorseError("provider", "connect turn needs routing metadata");
    }
    const providerId: ProviderId = request.providerId;
    const key = this.store.keyById(String(request.keyId));
    if (key === undefined || key.providerId !== String(providerId)) {
      throw new MorseError("provider", "the selected API key is unavailable");
    }
    const row = this.store.modelByRef(request.model.slug);
    if (row === undefined) {
      throw new MorseError("provider", `unknown model "${request.model.slug}"`);
    }
    const definition = definitionById(providerId, this.baseUrls);
    const secret = open(
      { iv: key.iv, authTag: key.authTag, ciphertext: key.ciphertext },
      this.master,
    );
    this.store.markKeyUsed(key.id, this.now());
    return adapterFor(definition.protocol).streamTurn({
      request,
      provider: definition,
      model: discoveredOf(row),
      externalId: row.externalId,
      secret,
    });
  }

  private buildView(): ConnectView {
    const state = this.store.getState();
    const keys: ConnectKeyView[] = this.store.listKeys().map((row) => {
      let masked = "••••";
      try {
        masked = mask(
          open(
            { iv: row.iv, authTag: row.authTag, ciphertext: row.ciphertext },
            this.master,
          ),
        );
      } catch {
        masked = "••••";
      }
      return {
        id: row.id,
        providerId: row.providerId,
        label: row.label,
        masked,
        lastUsedAt: row.lastUsedAt,
        lastAuthErrorAt: row.lastAuthErrorAt,
        disabled: row.disabled || (this.cooldown.get(row.id) ?? 0) > this.now(),
      };
    });
    const models: ConnectModelView[] = this.store.listModels().map((row) => ({
      ref: `${row.providerId}/${row.externalId}`,
      providerId: row.providerId,
      displayName: row.displayName,
      contextWindow: row.contextWindow,
      reasoningLevels: parsedLevels(row.reasoningLevels),
      active: state.modelRef === `${row.providerId}/${row.externalId}`,
    }));
    const active =
      state.modelRef === null
        ? undefined
        : this.store.modelByRef(state.modelRef);
    return {
      backend: state.backend === "connect" ? "connect" : "codex",
      activeModelRef: state.modelRef,
      activeModelLabel: active?.displayName ?? state.modelRef,
      activeKeyId: state.keyId,
      effort: state.effort,
      keys,
      models,
    };
  }
}
