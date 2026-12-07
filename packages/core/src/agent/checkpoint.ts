import type { FileSystem } from "../ports/fs";

/**
 * A checkpoint taken before files are mutated, so a failed mutation can put
 * the workspace back exactly as it was. The first snapshot of each path
 * wins; later snapshots never move the restore point.
 */
export type MutationCheckpoint = {
  /** Remember the current bytes of `path` (or that it does not exist). */
  snapshot(path: string): Promise<void>;
  /** Restore every snapshotted path to its remembered state. */
  rollback(): Promise<void>;
  /** Forget all snapshots without touching the files. */
  discard(): void;
};

type SavedFile = { existed: true; content: string } | { existed: false };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function createMutationCheckpoint(fs: FileSystem): MutationCheckpoint {
  const saved = new Map<string, SavedFile>();

  return {
    async snapshot(path) {
      if (saved.has(path)) return;
      try {
        const bytes = await fs.readFile(path);
        saved.set(path, { existed: true, content: bytes.toString("utf8") });
      } catch (cause) {
        const code =
          isRecord(cause) && typeof cause["code"] === "string"
            ? cause["code"]
            : undefined;
        if (code === "ENOENT") {
          saved.set(path, { existed: false });
          return;
        }
        throw cause;
      }
    },
    async rollback() {
      let firstError: unknown = null;
      for (const [path, entry] of saved) {
        try {
          if (entry.existed) {
            await fs.writeFile(path, entry.content);
          } else if (fs.remove !== undefined) {
            await fs.remove(path);
          }
        } catch (cause) {
          firstError ??= cause;
        }
      }
      saved.clear();
      if (firstError !== null) {
        throw firstError instanceof Error
          ? firstError
          : new Error("checkpoint rollback failed", { cause: firstError });
      }
    },
    discard() {
      saved.clear();
    },
  };
}
