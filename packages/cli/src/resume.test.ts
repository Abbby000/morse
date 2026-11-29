import { expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Interface } from "node:readline/promises";
import type { Agent, HistoryItem } from "@morse/core";
import { createFileSessionStore } from "@morse/adapters-local";
import { parseRecording, readRecording, ResumeError } from "./resume";
import { repl } from "./repl";

function jsonl(events: readonly unknown[]): string {
  return `${events.map((event) => JSON.stringify(event)).join("\n")}\n`;
}

function tempFile(contents: string): Promise<string> {
  return mkdtemp(join(tmpdir(), "morse-resume-")).then(async (directory) => {
    const path = join(directory, "session.jsonl");
    await writeFile(path, contents, "utf8");
    return path;
  });
}

const runEnd = {
  type: "run_complete",
  stopReason: "end_turn",
  usage: { inputTokens: 10, outputTokens: 5 },
  durationMs: 120,
  model: "test-model",
  contextPercent: 3,
};

test("a recording rebuilds the conversation", () => {
  const recording = parseRecording(
    jsonl([
      { type: "user_message", text: "fix the failing test" },
      { type: "run_start" },
      { type: "assistant_text_delta", text: "I will " },
      { type: "assistant_text_delta", text: "read the file." },
      {
        type: "tool_call",
        call: { name: "read", args: { path: "a.ts" } },
      },
      {
        type: "tool_result",
        call: { name: "read", args: { path: "a.ts" } },
        result: { ok: true, output: "1| x" },
      },
      runEnd,
    ]),
  );

  expect(recording.items).toEqual([
    { role: "user", text: "fix the failing test" },
    { role: "assistant", text: "I will read the file." },
    {
      kind: "tool_round",
      call: { id: "call-1", name: "read", args: { path: "a.ts" } },
      result: { ok: true, output: "1| x" },
    },
  ]);
  expect(recording.userMessages).toBe(1);
  expect(recording.assistantMessages).toBe(1);
  expect(recording.toolRounds).toBe(1);
});

test("reasoning never becomes assistant text", () => {
  const recording = parseRecording(
    jsonl([
      { type: "user_message", text: "hello" },
      { type: "reasoning_delta", text: "secret thoughts" },
      { type: "assistant_text_delta", text: "the answer" },
      runEnd,
    ]),
  );

  expect(recording.items).toEqual([
    { role: "user", text: "hello" },
    { role: "assistant", text: "the answer" },
  ]);
});

test("the text of one turn is one assistant item", () => {
  const recording = parseRecording(
    jsonl([
      { type: "user_message", text: "go" },
      { type: "assistant_text_delta", text: "first " },
      { type: "assistant_text_delta", text: "second" },
      {
        type: "tool_call",
        call: { name: "bash", args: { command: "ls" } },
      },
      {
        type: "tool_result",
        call: { name: "bash", args: { command: "ls" } },
        result: { ok: true, output: "a.ts" },
      },
      { type: "assistant_text_delta", text: "done" },
      runEnd,
    ]),
  );

  expect(recording.items).toEqual([
    { role: "user", text: "go" },
    { role: "assistant", text: "first second" },
    {
      kind: "tool_round",
      call: { id: "call-1", name: "bash", args: { command: "ls" } },
      result: { ok: true, output: "a.ts" },
    },
    { role: "assistant", text: "done" },
  ]);
});

test("a tool call and its result stay one item", () => {
  const recording = parseRecording(
    jsonl([
      { type: "user_message", text: "go" },
      {
        type: "tool_call",
        call: { name: "read", args: { path: "a.ts" } },
      },
      {
        type: "tool_result",
        call: { name: "read", args: { path: "a.ts" } },
        result: { ok: false, error: "the user denied permission" },
      },
      runEnd,
    ]),
  );

  const round = recording.items[1];
  expect(round).toEqual({
    kind: "tool_round",
    call: { id: "call-1", name: "read", args: { path: "a.ts" } },
    result: { ok: false, error: "the user denied permission" },
  });
  expect(recording.items.length).toBe(2);
});

test("an unfinished tool call is dropped, not half committed", () => {
  const recording = parseRecording(
    jsonl([
      { type: "user_message", text: "go" },
      {
        type: "tool_call",
        call: { name: "bash", args: { command: "rm -rf x" } },
      },
    ]),
  );

  expect(recording.items).toEqual([{ role: "user", text: "go" }]);
  expect(recording.droppedCalls).toBe(1);
  expect(recording.items.some((item) => "kind" in item)).toBe(false);
});

test("a call that lost its result to a later call is dropped", () => {
  const recording = parseRecording(
    jsonl([
      { type: "user_message", text: "go" },
      { type: "tool_call", call: { name: "bash", args: { command: "a" } } },
      { type: "tool_call", call: { name: "bash", args: { command: "b" } } },
      {
        type: "tool_result",
        call: { name: "bash", args: { command: "b" } },
        result: { ok: true, output: "b" },
      },
      runEnd,
    ]),
  );

  expect(recording.items.length).toBe(2);
  expect(recording.droppedCalls).toBe(1);
  const round = recording.items[1];
  expect(round).toEqual({
    kind: "tool_round",
    call: { id: "call-2", name: "bash", args: { command: "b" } },
    result: { ok: true, output: "b" },
  });
});

test("a malformed recording gives a clear error", () => {
  expect(() => parseRecording("{not json\n", "session.jsonl")).toThrow(
    ResumeError,
  );
  expect(() => parseRecording("{not json\n", "session.jsonl")).toThrow(
    /session\.jsonl:1: invalid JSON/,
  );
});

test("an event that is not an event gives a clear error", () => {
  expect(() => parseRecording('{"hello":1}\n', "session.jsonl")).toThrow(
    /session\.jsonl:1: missing an event type/,
  );
});

test("a tool result without its call gives a clear error", () => {
  const broken = jsonl([
    {
      type: "tool_result",
      call: { name: "read", args: { path: "a.ts" } },
      result: { ok: true, output: "x" },
    },
  ]);
  expect(() => parseRecording(broken, "session.jsonl")).toThrow(
    /session\.jsonl:1: tool_result has no matching tool_call/,
  );
});

test("a broken tool result gives a clear error", () => {
  const broken = jsonl([
    { type: "tool_call", call: { name: "read", args: { path: "a.ts" } } },
    {
      type: "tool_result",
      call: { name: "read", args: { path: "a.ts" } },
      result: { output: "x" },
    },
  ]);
  expect(() => parseRecording(broken, "session.jsonl")).toThrow(
    /session\.jsonl:2: tool_result has no ok flag/,
  );
});

test("a recording without a conversation gives a clear error", () => {
  expect(() => parseRecording(jsonl([{ type: "run_start" }]))).toThrow(
    /holds no conversation/,
  );
});

test("a missing file gives a clear error", async () => {
  const path = join(tmpdir(), "morse-resume-missing", "nope.jsonl");
  await expect(readRecording(path)).rejects.toThrow(/cannot read/);
});

test("a recorded file on disk is read back", async () => {
  const path = await tempFile(
    jsonl([
      { type: "user_message", text: "fix the failing test" },
      { type: "assistant_text_delta", text: "on it" },
      runEnd,
    ]),
  );
  const recording = await readRecording(path);
  expect(recording.items).toEqual([
    { role: "user", text: "fix the failing test" },
    { role: "assistant", text: "on it" },
  ]);
});

test("a checkpoint resume preserves opaque assistant continuation", async () => {
  const dir = await mkdtemp(join(tmpdir(), "morse-resume-checkpoint-"));
  const path = join(dir, "session.json");
  const store = createFileSessionStore(path);
  const checkpoint = {
    version: 1 as const,
    id: "cp-1",
    createdAt: new Date().toISOString(),
    history: [
      { role: "user" as const, text: "hi" },
      {
        role: "assistant" as const,
        text: "thinking",
        continuation: [{ type: "reasoning", encrypted: "opaque" }],
      },
    ] as HistoryItem[],
  };
  await store.save(checkpoint);
  const recording = await readRecording(path);
  expect(recording.items[1]).toEqual(checkpoint.history[1]);
});

type FakeAgent = {
  agent: Agent;
  resumed: HistoryItem[];
  runs: string[];
};

function fakeAgent(): FakeAgent {
  const resumed: HistoryItem[] = [];
  const runs: string[] = [];
  const agent: Agent = {
    run: async (prompt: string) => {
      runs.push(prompt);
      return {
        text: "",
        stopReason: "end_turn",
        usage: { inputTokens: 0, outputTokens: 0 },
      };
    },
    reset: () => {},
    resume: (items) => {
      resumed.length = 0;
      resumed.push(...items);
    },
    snapshot: () => resumed.map((item) => ({ ...item })),
    checkpoint: async () => null,
    restore: async () => true,
    listCheckpoints: async () => [],
  };
  return { agent, resumed, runs };
}

function readerFor(lines: readonly string[]): Interface {
  const queue = [...lines];
  return {
    question: async (): Promise<string> => queue.shift() ?? "/exit",
  } as unknown as Interface;
}

async function runSession(
  agent: Agent,
  lines: readonly string[],
): Promise<{ out: string; err: string }> {
  const outWrite = process.stdout.write.bind(process.stdout);
  const errWrite = process.stderr.write.bind(process.stderr);
  let out = "";
  let err = "";
  process.stdout.write = ((chunk: string) => {
    out += chunk;
    return true;
  }) as typeof process.stdout.write;
  process.stderr.write = ((chunk: string) => {
    err += chunk;
    return true;
  }) as typeof process.stderr.write;
  try {
    await repl(agent, readerFor(lines));
  } finally {
    process.stdout.write = outWrite;
    process.stderr.write = errWrite;
  }
  return { out, err };
}

test("the session resumes a recording and says so", async () => {
  const path = await tempFile(
    jsonl([
      { type: "user_message", text: "fix the failing test" },
      { type: "assistant_text_delta", text: "on it" },
      runEnd,
    ]),
  );
  const { agent, resumed } = fakeAgent();

  const { out } = await runSession(agent, [`/resume ${path}`, "/exit"]);

  expect(resumed).toEqual([
    { role: "user", text: "fix the failing test" },
    { role: "assistant", text: "on it" },
  ]);
  expect(out).toContain(`resumed 2 items from ${path}`);
});

test("a quoted path with spaces is read", async () => {
  const directory = await mkdtemp(join(tmpdir(), "morse resume "));
  const path = join(directory, "session one.jsonl");
  await writeFile(
    path,
    jsonl([{ type: "user_message", text: "fix the failing test" }, runEnd]),
    "utf8",
  );
  const { agent, resumed } = fakeAgent();

  const { out } = await runSession(agent, [`/resume "${path}"`, "/exit"]);

  expect(resumed).toEqual([{ role: "user", text: "fix the failing test" }]);
  expect(out).toContain("resumed 1 items from");
});

test("the session says when a tool call was left unfinished", async () => {
  const path = await tempFile(
    jsonl([
      { type: "user_message", text: "go" },
      { type: "tool_call", call: { name: "bash", args: { command: "ls" } } },
    ]),
  );
  const { agent, resumed } = fakeAgent();

  const { out } = await runSession(agent, [`/resume ${path}`, "/exit"]);

  expect(resumed).toEqual([{ role: "user", text: "go" }]);
  expect(out).toContain("1 unfinished tool call dropped");
});

test("the session says when an event type is not known", async () => {
  const path = await tempFile(
    jsonl([
      { type: "user_message", text: "go" },
      { type: "some_future_event", text: "?" },
    ]),
  );
  const { agent } = fakeAgent();

  const { out } = await runSession(agent, [`/resume ${path}`, "/exit"]);

  expect(out).toContain("ignored some_future_event");
});

test("a broken recording leaves the conversation alone", async () => {
  const { agent, resumed } = fakeAgent();

  const { out, err } = await runSession(agent, [
    "/resume no-such-file.jsonl",
    "/exit",
  ]);

  expect(resumed.length).toBe(0);
  expect(err).toContain("cannot read");
  expect(out).not.toContain("resumed");
});

test("resume without a file shows the usage", async () => {
  const { agent, resumed } = fakeAgent();

  const { out } = await runSession(agent, ["/resume", "/exit"]);

  expect(resumed.length).toBe(0);
  expect(out).toContain("/resume <file.jsonl>");
});

test("an unknown slash command is not sent to the agent", async () => {
  const { agent, runs } = fakeAgent();

  const { out } = await runSession(agent, ["/frobnicate now", "/exit"]);

  expect(runs).toEqual([]);
  expect(out).toContain("unknown command /frobnicate");
});
