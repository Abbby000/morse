import { Database, type SQLQueryBindings, type Statement } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import type {
  SessionCheckpoint,
  SessionCheckpointRef,
  SessionStore,
} from "@morse/core";
import { drizzle, type BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import type {
  AgentActionInput,
  AgentSelection,
  DecisionEdgeInput,
  DecisionInput,
  DecisionQuery,
  DecisionScope,
  DiscoveredModel,
} from "../domain";
import { MIGRATIONS } from "./migrations";
import type { SealedSecret } from "../connections/crypto";
import { formatDecisionContext } from "../decisions/decision-context";
import type { DecisionRecall, DecisionStore } from "../types";
import {
  actionLinksTable,
  actionsTable,
  decisionEdgesTable,
  decisionsTable,
  keysTable,
  modelsTable,
  schema,
  sessionsTable,
  stateTable,
  type ActionRow,
  type DecisionEdgeRow,
  type DecisionRow,
  type KeyRow,
  type ModelRow,
  type StateRow,
} from "./schema";
import {
  normalizeScopeValue,
  queryMatches,
  sessionCheckpointOf,
  sessionRefOf,
} from "./mappers";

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
      return this.keyById(existing.id) as KeyRow; // typed-ok: the updated row was just written by this call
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
    return this.keyById(input.id) as KeyRow; // typed-ok: the inserted row was just written by this call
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
    ) as readonly ModelRow[]; // typed-ok: drizzle returns rows typed by the table schema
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
    return this.db.select().from(stateTable).all()[0] as StateRow; // typed-ok: the singleton state row exists after the insert above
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
