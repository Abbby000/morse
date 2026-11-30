import { resolve, sep } from "node:path";
import type {
  HistoryItem,
  SessionCheckpoint,
  SessionCheckpointRef,
} from "@morse/core";
import type { DecisionQuery, DecisionScopeKind } from "../domain";
import type { SessionRow } from "./schema";

export function parseSessionHistory(raw: string): HistoryItem[] | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HistoryItem[]) : null;
  } catch {
    return null;
  }
}

export function sessionRefOf(row: SessionRow): SessionCheckpointRef {
  return {
    id: row.id,
    createdAt: row.createdAt,
    ...(row.cwd === null ? {} : { cwd: row.cwd }),
    ...(row.model === null ? {} : { model: row.model }),
    ...(row.effort === null ? {} : { effort: row.effort }),
  };
}

export function sessionCheckpointOf(row: SessionRow): SessionCheckpoint | null {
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

export function normalizeScopeValue(
  kind: DecisionScopeKind,
  value: string,
): string {
  if (kind === "content") return value.trim();
  const resolved = resolve(value);
  return resolved.length > sep.length && resolved.endsWith(sep)
    ? resolved.slice(0, -sep.length)
    : resolved;
}

export function scopeMatches(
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

export type ScopedRow = {
  readonly scopeKind: DecisionScopeKind;
  readonly scopeValue: string;
  readonly sessionId: string | null;
  readonly checkpointId: string | null;
  readonly contentHash: string | null;
};

export function queryMatches(row: ScopedRow, query: DecisionQuery): boolean {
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
