import { Database, type SQLQueryBindings, type Statement } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import type {
  HistoryItem,
  SessionCheckpoint,
  SessionCheckpointRef,
  SessionStore,
} from "@morse/core";
import { drizzle, type BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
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
  type AgentActionInput,
  type AgentSelection,
  type DecisionEdgeInput,
  type DecisionInput,
  type DecisionQuery,
  type DecisionScope,
  type DecisionScopeKind,
  type DiscoveredModel,
} from "./domain";
import { MIGRATIONS } from "./migrations";
import type { SealedSecret } from "./crypto";
import { formatDecisionContext } from "./decision-context";
import type { DecisionRecall, DecisionStore } from "./types";

const keysTable = sqliteTable(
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

const modelsTable = sqliteTable(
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

const stateTable = sqliteTable("connect_agent_state", {
  id: integer("id").primaryKey(),
  backend: text("backend").notNull(),
  modelRef: text("model_ref"),
  keyId: text("key_id"),
  effort: text("effort"),
  updatedAt: integer("updated_at").notNull(),
});

const sessionsTable = sqliteTable("agent_sessions", {
  id: text("id").primaryKey(),
  createdAt: text("created_at").notNull(),
  history: text("history").notNull(),
  cwd: text("cwd"),
  model: text("model"),
  effort: text("effort"),
});

const decisionsTable = sqliteTable("agent_decisions", {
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

const decisionEdgesTable = sqliteTable(
  "agent_decision_edges",
  {
    parentId: text("parent_id").notNull(),
    childId: text("child_id").notNull(),
    kind: text("kind", { enum: DECISION_EDGE_KINDS }).notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.parentId, table.childId] })],
);

const actionsTable = sqliteTable("agent_actions", {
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

const actionLinksTable = sqliteTable(
  "agent_action_links",
  {
    actionId: text("action_id").notNull(),
    decisionId: text("decision_id").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.actionId, table.decisionId] })],
);

export type KeyRow = typeof keysTable.$inferSelect;
export type ModelRow = typeof modelsTable.$inferSelect;
export type StateRow = typeof stateTable.$inferSelect;
export type SessionRow = typeof sessionsTable.$inferSelect;
export type DecisionRow = typeof decisionsTable.$inferSelect;
export type DecisionEdgeRow = typeof decisionEdgesTable.$inferSelect;
export type ActionRow = typeof actionsTable.$inferSelect;
export type ActionLinkRow = typeof actionLinksTable.$inferSelect;

export type NewKey = {
  readonly id: string;
  readonly providerId: string;
  readonly label: string;
  readonly fingerprint: string;
  readonly sealed: SealedSecret;
  readonly keyVersion: number;
  readonly createdAt: number;
};

export type StatePatch = {
  readonly backend?: AgentSelection["backend"];
  readonly modelRef?: string | null;
  readonly keyId?: string | null;
  readonly effort?: string | null;
};

function parseSessionHistory(raw: string): HistoryItem[] | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HistoryItem[]) : null;
  } catch {
    return null;
  }
}

function sessionRefOf(row: SessionRow): SessionCheckpointRef {
  return {
    id: row.id,
    createdAt: row.createdAt,
    ...(row.cwd === null ? {} : { cwd: row.cwd }),
    ...(row.model === null ? {} : { model: row.model }),
    ...(row.effort === null ? {} : { effort: row.effort }),
  };
}

function sessionCheckpointOf(row: SessionRow): SessionCheckpoint | null {
  const history = parseSessionHistory(row.history);
  if (history === null) return null;
  return {
    version: 1,
    id: row.id,
    createdAt: row.createdAt,
    history,
    ...(row.cwd === null ? {} : { cwd: row.cwd }),
    ...(row.model === null ? {} : { model: row.model }),
    ...(row.effort === null ? {} : { effort: row.effort }),
  };
}

function normalizeScopeValue(kind: DecisionScopeKind, value: string): string {
  if (kind === "content") return value.trim();
  const resolved = resolve(value);
  return resolved.length > sep.length && resolved.endsWith(sep)
    ? resolved.slice(0, -sep.length)
    : resolved;
}

function scopeMatches(
  kind: DecisionScopeKind,
  stored: string,
  wanted: string,
): boolean {
  const actual = normalizeScopeValue(kind, stored);
  const expected = normalizeScopeValue(kind, wanted);
  if (actual === expected) return true;
  if (kind === "repo") return false;
  return actual.startsWith(
    expected.endsWith(sep) ? expected : `${expected}${sep}`,
  );
}

type ScopedRow = {
  readonly scopeKind: DecisionScopeKind;
  readonly scopeValue: string;
  readonly sessionId: string | null;
  readonly checkpointId: string | null;
  readonly contentHash: string | null;
};

function queryMatches(row: ScopedRow, query: DecisionQuery): boolean {
  if (query.scope !== undefined) {
    const rowKind = row.scopeKind;
    const wanted = query.scope.kind;
    if (wanted === "path" && rowKind === "repo") {
      const root = normalizeScopeValue("repo", row.scopeValue);
      const target = normalizeScopeValue("path", query.scope.value);
      if (
        target !== root &&
        !target.startsWith(root.endsWith(sep) ? root : `${root}${sep}`)
      ) {
        return false;
      }
    } else if (
      !(wanted === "repo" || rowKind === wanted) ||
      !scopeMatches(rowKind, row.scopeValue, query.scope.value)
    ) {
      return false;
    }
  }
  if (
    query.contentHash !== undefined &&
    row.contentHash !== query.contentHash
  ) {
    return false;
  }
  if (query.sessionId !== undefined && row.sessionId !== query.sessionId) {
    return false;
  }
  if (
    query.checkpointId !== undefined &&
    row.checkpointId !== query.checkpointId
  ) {
    return false;
  }
  return true;
}

const schema = {
  keys: keysTable,
  models: modelsTable,
  state: stateTable,
  sessions: sessionsTable,
  decisions: decisionsTable,
  decisionEdges: decisionEdgesTable,
  actions: actionsTable,
  actionLinks: actionLinksTable,
};

class ConnectDatabase extends Database {
  private readonly statements = new Set<{ finalize(): void }>();

  override prepare<
    ReturnType,
    ParamsType extends SQLQueryBindings | SQLQueryBindings[],
  >(
    sql: string,
    params?: ParamsType,
  ): Statement<
    ReturnType,
    ParamsType extends any[] ? ParamsType : [ParamsType]
  > {
    const statement = super.prepare<ReturnType, ParamsType>(sql, params);
    this.statements.add(statement);
    return statement;
  }

  override close(): void {
    for (const statement of this.statements) statement.finalize();
    this.statements.clear();
    super.close();
  }
}

const COLUMN_UPGRADES: Record<string, Record<string, string>> = {
  agent_decisions: {
    status: "TEXT NOT NULL DEFAULT 'accepted'",
    confidence: "REAL NOT NULL DEFAULT 1",
    session_id: "TEXT",
    checkpoint_id: "TEXT",
    content_hash: "TEXT",
  },
  agent_decision_edges: {
    kind: "TEXT NOT NULL DEFAULT 'follows'",
  },
};

function ensureColumns(sqlite: ConnectDatabase): void {
  for (const [table, columns] of Object.entries(COLUMN_UPGRADES)) {
    const rows = sqlite
      .query<{ name: string }, []>(`PRAGMA table_info(${table})`)
      .all();
    const existing = new Set(rows.map((row) => row.name));
    for (const [name, definition] of Object.entries(columns)) {
      if (!existing.has(name)) {
        sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
      }
    }
  }
}

export class ConnectStore {
  readonly sqlite: ConnectDatabase;
  readonly db: BunSQLiteDatabase<typeof schema>;

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true });
    this.sqlite = new ConnectDatabase(join(dataDir, "connect.sqlite"));
    this.sqlite.exec(MIGRATIONS);
    ensureColumns(this.sqlite);
    this.db = drizzle(this.sqlite, { schema });
  }

  close(): void {
    this.sqlite.close();
  }

  listKeys(): readonly KeyRow[] {
    return this.db.select().from(keysTable).all();
  }

  keysForProvider(providerId: string): readonly KeyRow[] {
    return this.db
      .select()
      .from(keysTable)
      .where(eq(keysTable.providerId, providerId))
      .all();
  }

  keyById(id: string): KeyRow | undefined {
    return this.db
      .select()
      .from(keysTable)
      .where(eq(keysTable.id, id))
      .all()[0];
  }

  upsertKey(input: NewKey): KeyRow {
    const existing = this.db
      .select()
      .from(keysTable)
      .where(
        and(
          eq(keysTable.providerId, input.providerId),
          eq(keysTable.fingerprint, input.fingerprint),
        ),
      )
      .all()[0];
    if (existing !== undefined) {
      this.db
        .update(keysTable)
        .set({
          label: input.label,
          iv: input.sealed.iv,
          authTag: input.sealed.authTag,
          ciphertext: input.sealed.ciphertext,
          keyVersion: input.keyVersion,
          disabled: false,
          lastAuthErrorAt: null,
        })
        .where(eq(keysTable.id, existing.id))
        .run();
      return this.keyById(existing.id) as KeyRow;
    }
    this.db
      .insert(keysTable)
      .values({
        id: input.id,
        providerId: input.providerId,
        label: input.label,
        fingerprint: input.fingerprint,
        iv: input.sealed.iv,
        authTag: input.sealed.authTag,
        ciphertext: input.sealed.ciphertext,
        keyVersion: input.keyVersion,
        createdAt: input.createdAt,
        disabled: false,
      })
      .run();
    return this.keyById(input.id) as KeyRow;
  }

  markKeyUsed(id: string, now: number): void {
    this.db
      .update(keysTable)
      .set({ lastUsedAt: now })
      .where(eq(keysTable.id, id))
      .run();
  }

  markAuthError(id: string, now: number): void {
    this.db
      .update(keysTable)
      .set({ lastAuthErrorAt: now, disabled: true })
      .where(eq(keysTable.id, id))
      .run();
  }

  clearAuthError(id: string): void {
    this.db
      .update(keysTable)
      .set({ lastAuthErrorAt: null, disabled: false })
      .where(eq(keysTable.id, id))
      .run();
  }

  removeKey(id: string): void {
    this.db.delete(keysTable).where(eq(keysTable.id, id)).run();
  }

  listModels(providerId?: string): readonly ModelRow[] {
    const query = this.db.select().from(modelsTable);
    return (
      providerId === undefined
        ? query.all()
        : query.where(eq(modelsTable.providerId, providerId)).all()
    ) as readonly ModelRow[];
  }

  modelByRef(ref: string): ModelRow | undefined {
    return this.db
      .select()
      .from(modelsTable)
      .where(eq(modelsTable.ref, ref))
      .all()[0];
  }

  pruneAndUpsertModels(
    providerId: string,
    models: readonly DiscoveredModel[],
    keyId: string,
    now: number,
  ): void {
    const refs = new Set(
      models.map((model) => `${providerId}/${model.externalId}`),
    );
    this.db.transaction((tx) => {
      for (const model of models) {
        const ref = `${providerId}/${model.externalId}`;
        tx.insert(modelsTable)
          .values({
            ref,
            providerId,
            externalId: model.externalId,
            displayName: model.displayName,
            contextWindow: model.contextWindow,
            reasoningLevels: JSON.stringify(model.reasoningLevels),
            priority: model.priority,
            supportedInApi: model.supportedInApi,
            fetchedFromKeyId: keyId,
            fetchedAt: now,
          })
          .onConflictDoUpdate({
            target: modelsTable.ref,
            set: {
              displayName: model.displayName,
              contextWindow: model.contextWindow,
              reasoningLevels: JSON.stringify(model.reasoningLevels),
              priority: model.priority,
              supportedInApi: model.supportedInApi,
              fetchedFromKeyId: keyId,
              fetchedAt: now,
            },
          })
          .run();
      }
      const existing = tx
        .select({ ref: modelsTable.ref })
        .from(modelsTable)
        .where(eq(modelsTable.providerId, providerId))
        .all();
      for (const row of existing) {
        if (!refs.has(row.ref)) {
          tx.delete(modelsTable).where(eq(modelsTable.ref, row.ref)).run();
        }
      }
    });
  }

  removeModelsForProvider(providerId: string): void {
    this.db
      .delete(modelsTable)
      .where(eq(modelsTable.providerId, providerId))
      .run();
  }

  getState(): StateRow {
    const row = this.db.select().from(stateTable).all()[0];
    if (row !== undefined) return row;
    this.db
      .insert(stateTable)
      .values({
        id: 1,
        backend: "codex",
        modelRef: null,
        keyId: null,
        effort: null,
        updatedAt: 0,
      })
      .run();
    return this.db.select().from(stateTable).all()[0] as StateRow;
  }

  setState(patch: StatePatch, now: number): StateRow {
    const current = this.getState();
    const next: {
      backend?: "codex" | "connect";
      modelRef?: string | null;
      keyId?: string | null;
      effort?: string | null;
    } = {};
    if (patch.backend !== undefined && patch.backend !== current.backend) {
      next.backend = patch.backend;
    }
    if (patch.modelRef !== undefined && patch.modelRef !== current.modelRef) {
      next.modelRef = patch.modelRef;
    }
    if (patch.keyId !== undefined && patch.keyId !== current.keyId) {
      next.keyId = patch.keyId;
    }
    if (patch.effort !== undefined && patch.effort !== current.effort) {
      next.effort = patch.effort;
    }
    if (Object.keys(next).length === 0) return current;
    this.db
      .update(stateTable)
      .set({ ...next, updatedAt: now })
      .where(eq(stateTable.id, 1))
      .run();
    return this.getState();
  }

  upsertSession(checkpoint: SessionCheckpoint): SessionCheckpoint | null {
    const values = {
      id: checkpoint.id,
      createdAt: checkpoint.createdAt,
      history: JSON.stringify(checkpoint.history),
      cwd: checkpoint.cwd ?? null,
      model: checkpoint.model ?? null,
      effort: checkpoint.effort ?? null,
    };
    this.db
      .insert(sessionsTable)
      .values(values)
      .onConflictDoUpdate({
        target: sessionsTable.id,
        set: {
          createdAt: values.createdAt,
          history: values.history,
          cwd: values.cwd,
          model: values.model,
          effort: values.effort,
        },
      })
      .run();
    return this.loadSession(checkpoint.id);
  }

  loadSession(id?: string): SessionCheckpoint | null {
    const query =
      id === undefined
        ? this.db.select().from(sessionsTable)
        : this.db.select().from(sessionsTable).where(eq(sessionsTable.id, id));
    const row = query.all()[0];
    return row === undefined ? null : sessionCheckpointOf(row);
  }

  listSessions(): SessionCheckpointRef[] {
    return this.db
      .select()
      .from(sessionsTable)
      .orderBy(desc(sessionsTable.createdAt), desc(sessionsTable.id))
      .all()
      .map((row) => sessionRefOf(row));
  }

  pruneSessions(keep = 10): number {
    const stale = this.listSessions().slice(keep);
    if (stale.length === 0) return 0;
    this.db.transaction((tx) => {
      for (const ref of stale) {
        tx.delete(sessionsTable).where(eq(sessionsTable.id, ref.id)).run();
      }
    });
    return stale.length;
  }

  saveDecision(input: DecisionInput): DecisionRow {
    const row = {
      id: input.id,
      scopeKind: input.scopeKind,
      scopeValue: normalizeScopeValue(input.scopeKind, input.scopeValue),
      decision: input.decision.trim(),
      rationale: input.rationale.trim(),
      evidence: input.evidence.trim(),
      createdAt: input.createdAt,
      status: input.status ?? "accepted",
      confidence: input.confidence ?? 1,
      sessionId: input.sessionId ?? null,
      checkpointId: input.checkpointId ?? null,
      contentHash: input.contentHash ?? null,
    };
    this.db
      .insert(decisionsTable)
      .values(row)
      .onConflictDoUpdate({
        target: decisionsTable.id,
        set: {
          scopeKind: row.scopeKind,
          scopeValue: row.scopeValue,
          decision: row.decision,
          rationale: row.rationale,
          evidence: row.evidence,
          createdAt: row.createdAt,
          status: row.status,
          confidence: row.confidence,
          sessionId: row.sessionId,
          checkpointId: row.checkpointId,
          contentHash: row.contentHash,
        },
      })
      .run();
    return row;
  }

  listDecisions(query: DecisionQuery): DecisionRow[] {
    const rows = this.db
      .select()
      .from(decisionsTable)
      .orderBy(desc(decisionsTable.createdAt), desc(decisionsTable.id))
      .all()
      .filter(
        (row) =>
          queryMatches(row, query) &&
          (query.status === undefined || row.status === query.status),
      );
    return query.limit === undefined ? rows : rows.slice(0, query.limit);
  }

  listForScope(scope: DecisionScope): DecisionRow[] {
    return this.listDecisions({ scope });
  }

  addDecisionEdge(input: DecisionEdgeInput): void {
    const createdAt = input.createdAt ?? new Date().toISOString();
    this.db
      .insert(decisionEdgesTable)
      .values({
        parentId: input.parentId,
        childId: input.childId,
        kind: input.kind ?? "follows",
        createdAt,
      })
      .onConflictDoUpdate({
        target: [decisionEdgesTable.parentId, decisionEdgesTable.childId],
        set: { kind: input.kind ?? "follows", createdAt },
      })
      .run();
  }

  listDecisionEdges(parentId: string): DecisionEdgeRow[] {
    return this.db
      .select()
      .from(decisionEdgesTable)
      .where(eq(decisionEdgesTable.parentId, parentId))
      .orderBy(
        desc(decisionEdgesTable.createdAt),
        desc(decisionEdgesTable.childId),
      )
      .all();
  }

  listDecisionEdgesForQuery(query: DecisionQuery): DecisionEdgeRow[] {
    const ids = this.listDecisions(query).map((row) => row.id);
    if (ids.length === 0) return [];
    return this.db
      .select()
      .from(decisionEdgesTable)
      .where(
        or(
          inArray(decisionEdgesTable.parentId, ids),
          inArray(decisionEdgesTable.childId, ids),
        ),
      )
      .orderBy(
        desc(decisionEdgesTable.createdAt),
        desc(decisionEdgesTable.childId),
      )
      .all();
  }

  saveAction(input: AgentActionInput): ActionRow {
    const row = {
      id: input.id,
      action: input.action.trim(),
      scopeKind: input.scopeKind,
      scopeValue: normalizeScopeValue(input.scopeKind, input.scopeValue),
      evidence: input.evidence.trim(),
      createdAt: input.createdAt,
      sessionId: input.sessionId ?? null,
      checkpointId: input.checkpointId ?? null,
      contentHash: input.contentHash ?? null,
    };
    this.db
      .insert(actionsTable)
      .values(row)
      .onConflictDoUpdate({
        target: actionsTable.id,
        set: {
          action: row.action,
          scopeKind: row.scopeKind,
          scopeValue: row.scopeValue,
          evidence: row.evidence,
          createdAt: row.createdAt,
          sessionId: row.sessionId,
          checkpointId: row.checkpointId,
          contentHash: row.contentHash,
        },
      })
      .run();
    if (input.decisionId !== undefined) {
      this.linkAction({
        actionId: row.id,
        decisionId: input.decisionId,
        createdAt: row.createdAt,
      });
    }
    return row;
  }

  listActions(query: DecisionQuery): ActionRow[] {
    const rows = this.db
      .select()
      .from(actionsTable)
      .orderBy(desc(actionsTable.createdAt), desc(actionsTable.id))
      .all()
      .filter((row) => queryMatches(row, query));
    return query.limit === undefined ? rows : rows.slice(0, query.limit);
  }

  linkAction(input: {
    readonly actionId: string;
    readonly decisionId: string;
    readonly createdAt?: string;
  }): void {
    const createdAt = input.createdAt ?? new Date().toISOString();
    this.db
      .insert(actionLinksTable)
      .values({
        actionId: input.actionId,
        decisionId: input.decisionId,
        createdAt,
      })
      .onConflictDoUpdate({
        target: [actionLinksTable.actionId, actionLinksTable.decisionId],
        set: { createdAt },
      })
      .run();
  }

  linkCheckpoint(sessionId: string, checkpointId: string): void {
    this.db.transaction((tx) => {
      tx.update(decisionsTable)
        .set({ checkpointId })
        .where(
          and(
            eq(decisionsTable.sessionId, sessionId),
            isNull(decisionsTable.checkpointId),
          ),
        )
        .run();
      tx.update(actionsTable)
        .set({ checkpointId })
        .where(
          and(
            eq(actionsTable.sessionId, sessionId),
            isNull(actionsTable.checkpointId),
          ),
        )
        .run();
    });
  }

  recall(query: DecisionQuery): DecisionRecall {
    return {
      decisions: this.listDecisions(query),
      edges: this.listDecisionEdgesForQuery(query),
      actions: this.listActions(query),
    };
  }

  context(query: DecisionQuery): string {
    return formatDecisionContext(query, this.recall(query));
  }

  decisionStore(): DecisionStore {
    const store = this;
    return {
      save(input) {
        return store.saveDecision(input);
      },
      list(query) {
        return store.listDecisions(query);
      },
      listForScope(scope) {
        return store.listForScope(scope);
      },
      addEdge(input) {
        store.addDecisionEdge(input);
      },
      listEdges(parentId) {
        return store.listDecisionEdges(parentId);
      },
      listEdgesForScope(scope) {
        return store.listDecisionEdgesForQuery({ scope });
      },
      recall(query) {
        return store.recall(query);
      },
      saveAction(input) {
        return store.saveAction(input);
      },
      listActions(query) {
        return store.listActions(query);
      },
      linkAction(input) {
        store.linkAction(input);
      },
      linkCheckpoint(sessionId, checkpointId) {
        store.linkCheckpoint(sessionId, checkpointId);
      },
      context(query) {
        return store.context(query);
      },
    };
  }

  sessionStore(): SessionStore {
    const store = this;
    return {
      async save(checkpoint) {
        store.upsertSession(checkpoint);
        return {
          id: checkpoint.id,
          createdAt: checkpoint.createdAt,
          ...(checkpoint.cwd ? { cwd: checkpoint.cwd } : null),
          ...(checkpoint.model ? { model: checkpoint.model } : null),
          ...(checkpoint.effort ? { effort: checkpoint.effort } : null),
        };
      },
      async load(id) {
        return store.loadSession(id);
      },
      async list() {
        return store.listSessions();
      },
      async prune(keep = 10) {
        return store.pruneSessions(keep);
      },
    };
  }
}
