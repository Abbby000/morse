import { afterEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConnectStore } from "./index";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "morse-connect-store-"));
  dirs.push(dir);
  return dir;
}

// Legacy schema: the agent_decisions and agent_decision_edges tables as they
// were before the status, confidence, session, checkpoint, hash, and kind
// columns existed. COLUMN_UPGRADES in database.ts adds exactly those columns.
function buildLegacyDatabase(dataDir: string): void {
  const raw = new Database(join(dataDir, "connect.sqlite"));
  try {
    raw.run(`
      CREATE TABLE agent_decisions (
        id TEXT PRIMARY KEY,
        scope_kind TEXT NOT NULL,
        scope_value TEXT NOT NULL,
        decision TEXT NOT NULL,
        rationale TEXT NOT NULL,
        evidence TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`);
    raw.run(`
      CREATE INDEX agent_decisions_scope_kind_value
        ON agent_decisions (scope_kind, scope_value)`);
    raw.run(`
      CREATE TABLE agent_decision_edges (
        parent_id TEXT NOT NULL,
        child_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (parent_id, child_id)
      )`);
    raw.run(`
      CREATE INDEX agent_decision_edges_parent_id
        ON agent_decision_edges (parent_id)`);
    const insertDecision = `
      INSERT INTO agent_decisions
        (id, scope_kind, scope_value, decision, rationale, evidence, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`;
    raw.run(insertDecision, [
      "decision-1",
      "repo",
      "morse-repo",
      "Use bun:sqlite for the store",
      "One local database file",
      "database.ts",
      "2026-01-01T00:00:00.000Z",
    ]);
    raw.run(insertDecision, [
      "decision-2",
      "repo",
      "morse-repo",
      "Add edges between decisions",
      "Edges keep the reasoning chain",
      "migrations.ts",
      "2026-01-02T00:00:00.000Z",
    ]);
    raw.run(
      `
        INSERT INTO agent_decision_edges (parent_id, child_id, created_at)
        VALUES (?, ?, ?)`,
      ["decision-1", "decision-2", "2026-01-02T00:00:00.000Z"],
    );
  } finally {
    raw.close();
  }
}

function columnNames(store: ConnectStore, table: string): string[] {
  return store.sqlite
    .query<{ name: string }, []>(`PRAGMA table_info(${table})`)
    .all()
    .map((row) => row.name);
}

function snapshot(store: ConnectStore) {
  return {
    decisionColumns: columnNames(store, "agent_decisions"),
    edgeColumns: columnNames(store, "agent_decision_edges"),
    decisions: store.listDecisions({}),
    edges: store.listDecisionEdges("decision-1"),
  };
}

test("upgrading a legacy database adds the new columns and keeps existing rows", () => {
  const dataDir = tempDir();
  buildLegacyDatabase(dataDir);
  let store: ConnectStore | undefined;
  try {
    store = new ConnectStore(dataDir);
    expect(columnNames(store, "agent_decisions")).toEqual([
      "id",
      "scope_kind",
      "scope_value",
      "decision",
      "rationale",
      "evidence",
      "created_at",
      "status",
      "confidence",
      "session_id",
      "checkpoint_id",
      "content_hash",
    ]);
    expect(columnNames(store, "agent_decision_edges")).toEqual([
      "parent_id",
      "child_id",
      "created_at",
      "kind",
    ]);
    const decisions = store.listDecisions({});
    expect(decisions).toHaveLength(2);
    expect(decisions[0]).toEqual({
      id: "decision-2",
      scopeKind: "repo",
      scopeValue: "morse-repo",
      decision: "Add edges between decisions",
      rationale: "Edges keep the reasoning chain",
      evidence: "migrations.ts",
      createdAt: "2026-01-02T00:00:00.000Z",
      status: "accepted",
      confidence: 1,
      sessionId: null,
      checkpointId: null,
      contentHash: null,
    });
    expect(decisions[1]).toEqual({
      id: "decision-1",
      scopeKind: "repo",
      scopeValue: "morse-repo",
      decision: "Use bun:sqlite for the store",
      rationale: "One local database file",
      evidence: "database.ts",
      createdAt: "2026-01-01T00:00:00.000Z",
      status: "accepted",
      confidence: 1,
      sessionId: null,
      checkpointId: null,
      contentHash: null,
    });
    expect(store.listDecisionEdges("decision-1")).toEqual([
      {
        parentId: "decision-1",
        childId: "decision-2",
        kind: "follows",
        createdAt: "2026-01-02T00:00:00.000Z",
      },
    ]);
  } finally {
    store?.close();
  }
});

test("opening an upgraded database a second time changes nothing", () => {
  const dataDir = tempDir();
  buildLegacyDatabase(dataDir);
  let first: ConnectStore | undefined;
  let second: ConnectStore | undefined;
  try {
    first = new ConnectStore(dataDir);
    const upgraded = snapshot(first);
    first.close();
    first = undefined;
    second = new ConnectStore(dataDir);
    expect(snapshot(second)).toEqual(upgraded);
  } finally {
    first?.close();
    second?.close();
  }
});
