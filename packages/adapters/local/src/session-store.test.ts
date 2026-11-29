import { expect, test } from "bun:test";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HistoryItem } from "@morse/core";
import { createFileSessionStore } from "./session-store";

test("file session store round-trips a checkpoint", async () => {
  const dir = await mkdtemp(join(tmpdir(), "morse-session-store-"));
  const path = join(dir, "session.json");
  const store = createFileSessionStore(path);

  const checkpoint = {
    version: 1 as const,
    id: "cp-1",
    createdAt: "2026-11-22T00:00:00.000Z",
    history: [{ role: "user" as const, text: "hello" }],
  };
  await store.save(checkpoint);

  const loaded = await store.load();
  expect(loaded).toEqual(checkpoint);
  expect(await readFile(path, "utf8")).toContain('"version":1');
});

test("file session store preserves opaque assistant continuation", async () => {
  const dir = await mkdtemp(join(tmpdir(), "morse-session-store-"));
  const path = join(dir, "session.json");
  const store = createFileSessionStore(path);
  const checkpoint = {
    version: 1 as const,
    id: "cp-opaque",
    createdAt: "2026-11-22T00:00:00.000Z",
    history: [
      { role: "user", text: "hi" },
      {
        role: "assistant",
        text: "thinking",
        continuation: [{ type: "reasoning", encrypted: "opaque" }],
      },
    ] as HistoryItem[],
  };
  await store.save(checkpoint);
  const loaded = await store.load();
  expect(loaded?.history[1]).toEqual(checkpoint.history[1]);
});

test("file session store lists, loads by id, and prunes checkpoints", async () => {
  const dir = await mkdtemp(join(tmpdir(), "morse-session-store-"));
  const path = join(dir, "session.json");
  const store = createFileSessionStore(path);
  for (let i = 1; i <= 3; i += 1) {
    await store.save({
      version: 1,
      id: `cp-${i}`,
      createdAt: `2026-11-22T00:00:0${i}.000Z`,
      history: [{ role: "user", text: `msg-${i}` }],
    });
  }
  const refs = await store.list?.();
  expect(refs?.map((r) => r.id)).toEqual(["cp-3", "cp-2", "cp-1"]);
  expect((await store.load("cp-1"))?.history[0]).toEqual({
    role: "user",
    text: "msg-1",
  });
  expect(await store.prune?.(2)).toBe(1);
  expect((await store.list?.())?.map((r) => r.id)).toEqual(["cp-3", "cp-2"]);
});

test("file session store returns null for missing or invalid data", async () => {
  const dir = await mkdtemp(join(tmpdir(), "morse-session-store-"));
  const store = createFileSessionStore(join(dir, "missing.json"));
  expect(await store.load()).toBeNull();
});
