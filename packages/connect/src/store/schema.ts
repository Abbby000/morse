import {
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import {
  DECISION_EDGE_KINDS,
  DECISION_SCOPE_KINDS,
  DECISION_STATUSES,
} from "../domain";

export const keysTable = sqliteTable(
  "connect_keys",
  {
    id: text("id").primaryKey(),
    providerId: text("provider_id").notNull(),
    label: text("label").notNull(),
    fingerprint: text("fingerprint").notNull(),
    iv: text("iv").notNull(),
    authTag: text("auth_tag").notNull(),
    ciphertext: text("ciphertext").notNull(),
    keyVersion: integer("key_version").notNull(),
    createdAt: integer("created_at").notNull(),
    lastUsedAt: integer("last_used_at"),
    lastAuthErrorAt: integer("last_auth_error_at"),
    disabled: integer("disabled", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [
    uniqueIndex("connect_keys_provider_fingerprint").on(
      table.providerId,
      table.fingerprint,
    ),
  ],
);

export const modelsTable = sqliteTable(
  "connect_models",
  {
    ref: text("ref").primaryKey(),
    providerId: text("provider_id").notNull(),
    externalId: text("external_id").notNull(),
    displayName: text("display_name").notNull(),
    contextWindow: integer("context_window").notNull(),
    reasoningLevels: text("reasoning_levels").notNull(),
    priority: integer("priority").notNull(),
    supportedInApi: integer("supported_in_api", { mode: "boolean" })
      .notNull()
      .default(true),
    fetchedFromKeyId: text("fetched_from_key_id").notNull(),
    fetchedAt: integer("fetched_at").notNull(),
  },
  (table) => [
    uniqueIndex("connect_models_provider_external").on(
      table.providerId,
      table.externalId,
    ),
  ],
);

export const stateTable = sqliteTable("connect_agent_state", {
  id: integer("id").primaryKey(),
  backend: text("backend").notNull(),
  modelRef: text("model_ref"),
  keyId: text("key_id"),
  effort: text("effort"),
  updatedAt: integer("updated_at").notNull(),
});

export const sessionsTable = sqliteTable("agent_sessions", {
  id: text("id").primaryKey(),
  createdAt: text("created_at").notNull(),
  history: text("history").notNull(),
  cwd: text("cwd"),
  model: text("model"),
  effort: text("effort"),
});

export const decisionsTable = sqliteTable("agent_decisions", {
  id: text("id").primaryKey(),
  scopeKind: text("scope_kind", { enum: DECISION_SCOPE_KINDS }).notNull(),
  scopeValue: text("scope_value").notNull(),
  decision: text("decision").notNull(),
  rationale: text("rationale").notNull(),
  evidence: text("evidence").notNull(),
  createdAt: text("created_at").notNull(),
  status: text("status", { enum: DECISION_STATUSES }).notNull(),
  confidence: real("confidence").notNull(),
  sessionId: text("session_id"),
  checkpointId: text("checkpoint_id"),
  contentHash: text("content_hash"),
});

export const decisionEdgesTable = sqliteTable(
  "agent_decision_edges",
  {
    parentId: text("parent_id").notNull(),
    childId: text("child_id").notNull(),
    kind: text("kind", { enum: DECISION_EDGE_KINDS }).notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.parentId, table.childId] })],
);

export const actionsTable = sqliteTable("agent_actions", {
  id: text("id").primaryKey(),
  action: text("action").notNull(),
  scopeKind: text("scope_kind", { enum: DECISION_SCOPE_KINDS }).notNull(),
  scopeValue: text("scope_value").notNull(),
  evidence: text("evidence").notNull(),
  createdAt: text("created_at").notNull(),
  sessionId: text("session_id"),
  checkpointId: text("checkpoint_id"),
  contentHash: text("content_hash"),
});

export const actionLinksTable = sqliteTable(
  "agent_action_links",
  {
    actionId: text("action_id").notNull(),
    decisionId: text("decision_id").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.actionId, table.decisionId] })],
);

export const schema = {
  keys: keysTable,
  models: modelsTable,
  state: stateTable,
  sessions: sessionsTable,
  decisions: decisionsTable,
  decisionEdges: decisionEdgesTable,
  actions: actionsTable,
  actionLinks: actionLinksTable,
};

export type KeyRow = typeof keysTable.$inferSelect;
export type ModelRow = typeof modelsTable.$inferSelect;
export type StateRow = typeof stateTable.$inferSelect;
export type SessionRow = typeof sessionsTable.$inferSelect;
export type DecisionRow = typeof decisionsTable.$inferSelect;
export type DecisionEdgeRow = typeof decisionEdgesTable.$inferSelect;
export type ActionRow = typeof actionsTable.$inferSelect;
export type ActionLinkRow = typeof actionLinksTable.$inferSelect;
