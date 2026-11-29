import type { HistoryItem } from "../internal/types";

export type SessionCheckpoint = {
  readonly version: 1;
  readonly id: string;
  readonly createdAt: string;
  readonly history: readonly HistoryItem[];
  readonly cwd?: string;
  readonly model?: string;
  readonly effort?: string;
};

export type SessionCheckpointRef = {
  readonly id: string;
  readonly createdAt: string;
  readonly cwd?: string;
  readonly model?: string;
  readonly effort?: string;
};

export interface SessionStore {
  save(checkpoint: SessionCheckpoint): Promise<SessionCheckpointRef>;
  load(id?: string): Promise<SessionCheckpoint | null>;
  list?(): Promise<readonly SessionCheckpointRef[]>;
  prune?(keep?: number): Promise<number>;
}
