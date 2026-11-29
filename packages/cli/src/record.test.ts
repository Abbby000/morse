import { expect, test } from "bun:test";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentEvent } from "@morse/core";
import { createRecorder, replayFile } from "./record";

const events: AgentEvent[] = [
  { type: "assistant_text_delta", text: "hello " },
  { type: "assistant_text_delta", text: "world" },
  {
    type: "tool_result",
    call: { name: "read", args: { path: "note.txt" } },
    result: { ok: true, output: "file contents" },
  },
];

test("a recorded session replays to the same events", async () => {
  const directory = await mkdtemp(join(tmpdir(), "morse-record-"));
  const path = join(directory, "session.jsonl");

  const record = createRecorder(path, false);
  for (const event of events) record(event);
  await record.close();

  const lines = (await readFile(path, "utf8")).trim().split("\n");
  expect(lines.length).toBe(3);

  const replayed: AgentEvent[] = [];
  const count = await replayFile(path, (event) => replayed.push(event));
  expect(count).toBe(3);
  expect(replayed).toEqual(events);
});
