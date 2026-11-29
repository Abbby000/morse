import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import type {
  SessionCheckpoint,
  SessionCheckpointRef,
  SessionStore,
} from "@morse/core";

function refOf(checkpoint: SessionCheckpoint): SessionCheckpointRef {
  return {
    id: checkpoint.id,
    createdAt: checkpoint.createdAt,
    cwd: checkpoint.cwd,
    model: checkpoint.model,
    effort: checkpoint.effort,
  };
}

function parseCheckpoint(text: string): SessionCheckpoint | null {
  try {
    const parsed = JSON.parse(text) as Partial<SessionCheckpoint>;
    if (parsed.version !== 1 || !Array.isArray(parsed.history)) return null;
    const id =
      typeof parsed.id === "string" && parsed.id.length > 0
        ? parsed.id
        : "legacy";
    return {
      version: 1,
      id,
      createdAt:
        typeof parsed.createdAt === "string"
          ? parsed.createdAt
          : new Date(0).toISOString(),
      history: parsed.history,
      cwd: typeof parsed.cwd === "string" ? parsed.cwd : undefined,
      model: typeof parsed.model === "string" ? parsed.model : undefined,
      effort: typeof parsed.effort === "string" ? parsed.effort : undefined,
    };
  } catch {
    return null;
  }
}

async function atomicWrite(path: string, contents: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.${crypto.randomUUID()}.tmp`;
  await writeFile(temp, contents, "utf8");
  await rename(temp, path);
}

export function createFileSessionStore(path: string): SessionStore {
  const checkpointsDir = join(dirname(path), "checkpoints");

  async function readAt(file: string): Promise<SessionCheckpoint | null> {
    try {
      return parseCheckpoint(await readFile(file, "utf8"));
    } catch {
      return null;
    }
  }

  return {
    async save(checkpoint) {
      const ref = refOf(checkpoint);
      const contents = JSON.stringify(checkpoint);
      await atomicWrite(path, contents);
      await atomicWrite(
        join(checkpointsDir, `${checkpoint.id}.json`),
        contents,
      );
      return ref;
    },
    async load(id) {
      if (id !== undefined) return readAt(join(checkpointsDir, `${id}.json`));
      return readAt(path);
    },
    async list() {
      try {
        const names = await readdir(checkpointsDir);
        const refs: SessionCheckpointRef[] = [];
        for (const name of names) {
          if (!name.endsWith(".json")) continue;
          const checkpoint = await readAt(join(checkpointsDir, name));
          if (checkpoint !== null) refs.push(refOf(checkpoint));
        }
        refs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        return refs;
      } catch {
        const current = await readAt(path);
        return current === null ? [] : [refOf(current)];
      }
    },
    async prune(keep = 10) {
      const refs = await this.list?.();
      if (!refs || refs.length <= keep) return 0;
      const stale = refs.slice(keep);
      await Promise.all(
        stale.map((ref) =>
          rm(join(checkpointsDir, `${ref.id}.json`), { force: true }),
        ),
      );
      return stale.length;
    },
  };
}
