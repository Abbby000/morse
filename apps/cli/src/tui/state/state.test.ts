import { describe, expect, test } from "bun:test";
import type { AgentEvent } from "@morse/core";
import {
  MAX_LIVE_ITEMS,
  MAX_LIVE_TEXT_CHARS,
  MAX_SETTLED_ITEMS,
  initialState,
  notice,
  reduce,
  settleRun,
  statusLine,
} from "./state";

const config = { model: "luna" };

function apply(events: AgentEvent[]) {
  return events.reduce(reduce, initialState(config));
}

describe("tui reducer", () => {
  test("reasoning deltas build one live item", () => {
    const state = apply([
      { type: "run_start" },
      { type: "reasoning_delta", text: "checking " },
      { type: "reasoning_delta", text: "the file" },
    ]);
    expect(state.live).toHaveLength(1);
    expect(state.live[0]).toMatchObject({
      kind: "reasoning",
      text: "checking the file",
      streaming: true,
    });
  });

  test("live streaming text is capped, keeping the tail", () => {
    const events: AgentEvent[] = [{ type: "run_start" }];
    for (let i = 0; i < 40; i++) {
      events.push({
        type: "assistant_text_delta",
        text: "x".repeat(1000),
      });
    }
    events.push({ type: "assistant_text_delta", text: "END" });
    const state = apply(events);
    const item = state.live.at(-1);
    if (item?.kind !== "assistant") throw new Error("no assistant item");
    expect(item.text.length).toBeLessThanOrEqual(MAX_LIVE_TEXT_CHARS);
    expect(item.text.endsWith("END")).toBe(true);
  });

  test("a single oversized delta is capped on arrival", () => {
    const state = apply([
      { type: "assistant_text_delta", text: "y".repeat(50_000) },
    ]);
    const item = state.live.at(-1);
    if (item?.kind !== "assistant") throw new Error("no assistant item");
    expect(item.text.length).toBe(MAX_LIVE_TEXT_CHARS);
  });

  test("assistant text after reasoning starts a separate item", () => {
    const state = apply([
      { type: "reasoning_delta", text: "hmm" },
      { type: "assistant_text_delta", text: "answer" },
    ]);
    expect(state.live.map((item) => item.kind)).toEqual([
      "reasoning",
      "assistant",
    ]);
  });

  test("a checkpoint failure is shown as a warning", () => {
    const state = apply([{ type: "checkpoint_failed", error: "disk full" }]);
    expect(state.settled).toContainEqual(
      expect.objectContaining({
        kind: "system",
        variant: "warn",
        text: "Checkpoint failed: disk full",
      }),
    );
  });

  test("an assistant reset discards a failed stream before the retry", () => {
    const state = apply([
      { type: "reasoning_delta", text: "old thought" },
      { type: "assistant_text_delta", text: "partial " },
      { type: "assistant_reset" },
      { type: "assistant_text_delta", text: "done" },
    ]);
    expect(state.live).toHaveLength(1);
    expect(state.live[0]).toMatchObject({
      kind: "assistant",
      text: "done",
      streaming: true,
    });
  });

  test("a tool call settles the text that led to it", () => {
    const state = apply([
      { type: "assistant_text_delta", text: "looking" },
      { type: "tool_call", call: { name: "read", args: { path: "a.ts" } } },
    ]);
    expect(state.settled.map((item) => item.kind)).toEqual(["assistant"]);
    expect(state.settled[0]).toMatchObject({ streaming: false });
    expect(state.live.map((item) => item.kind)).toEqual(["tool_group"]);
    if (state.live[0]?.kind === "tool_group")
      expect(state.live[0].calls.map((call) => call.phase)).toEqual([
        "running",
      ]);
    expect(state.run.phase).toBe("tool_running");
  });

  test("streaming text settles exactly once across a tool boundary", () => {
    const state = apply([
      { type: "assistant_text_delta", text: "before " },
      { type: "tool_call", call: { name: "read", args: { path: "a.ts" } } },
      {
        type: "tool_result",
        call: { name: "read", args: { path: "a.ts" } },
        result: { ok: true, output: "a" },
      },
      { type: "assistant_text_delta", text: "after" },
      {
        type: "run_complete",
        stopReason: "end_turn",
        usage: { inputTokens: 1, outputTokens: 1 },
        durationMs: 1,
        model: "luna",
        contextPercent: 1,
      },
    ]);

    const texts = [...state.settled, ...state.live].flatMap((item) =>
      item.kind === "assistant" ? [item.text] : [],
    );
    expect(texts).toEqual(["before ", "after"]);
    expect(state.live).toHaveLength(0);
    expect(
      state.settled.filter(
        (item) =>
          (item.kind === "assistant" || item.kind === "reasoning") &&
          item.streaming,
      ),
    ).toHaveLength(0);
  });

  test("a tool result lands on the matching call and clears the active id", () => {
    const call = { name: "read", args: { path: "a.ts" } };
    const state = apply([
      { type: "tool_call", call },
      { type: "tool_result", call, result: { ok: true, output: "line 1" } },
    ]);
    expect(state.live[0]).toMatchObject({
      kind: "tool_group",
      calls: [{ phase: "done", result: { ok: true, output: "line 1" } }],
    });
    expect(state.run.activeToolId).toBeUndefined();
  });

  test("a result binds to its own call when another call is active", () => {
    const readA = { name: "read", args: { path: "a.ts" } };
    const readB = { name: "read", args: { path: "b.ts" } };
    const state = apply([
      { type: "tool_call", call: readA },
      { type: "tool_call", call: readB },
      { type: "tool_result", call: readA, result: { ok: true, output: "a" } },
    ]);
    expect(state.live).toHaveLength(1);
    if (state.live[0]?.kind !== "tool_group") throw new Error("no live group");
    expect(state.live[0].calls.map((call) => call.phase)).toEqual([
      "done",
      "running",
    ]);
  });

  test("consecutive live calls share one group and keep their results", () => {
    const readA = { name: "read", args: { path: "a.ts" } };
    const readB = { name: "read", args: { path: "b.ts" } };
    const state = apply([
      { type: "tool_call", call: readA },
      { type: "tool_result", call: readA, result: { ok: true, output: "a" } },
      { type: "tool_call", call: readB },
      { type: "tool_result", call: readB, result: { ok: true, output: "b" } },
    ]);
    expect(state.live).toHaveLength(1);
    if (state.live[0]?.kind !== "tool_group") throw new Error("no live group");
    expect(
      state.live[0].calls.map((call) => [
        call.summary,
        call.phase,
        call.result,
      ]),
    ).toEqual([
      ["a.ts", "done", { ok: true, output: "a" }],
      ["b.ts", "done", { ok: true, output: "b" }],
    ]);
  });

  test("a completed run collapses consecutive tools into one group", () => {
    const state = apply([
      { type: "tool_call", call: { name: "read", args: { path: "a.ts" } } },
      {
        type: "tool_result",
        call: { name: "read", args: { path: "a.ts" } },
        result: { ok: true, output: "a" },
      },
      { type: "tool_call", call: { name: "read", args: { path: "b.ts" } } },
      {
        type: "tool_result",
        call: { name: "read", args: { path: "b.ts" } },
        result: { ok: true, output: "b" },
      },
      {
        type: "run_complete",
        stopReason: "end_turn",
        usage: { inputTokens: 10, outputTokens: 2 },
        durationMs: 900,
        model: "luna",
        contextPercent: 4,
      },
    ]);
    const groups = state.settled.filter((item) => item.kind === "tool_group");
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ kind: "tool_group" });
    if (groups[0]?.kind === "tool_group")
      expect(groups[0].calls).toHaveLength(2);
    expect(state.live).toHaveLength(0);
    expect(state.run.phase).toBe("completed");
    expect(state.run.contextPercent).toBe(4);
  });

  test("a mixed run keeps one group item and the view splits it by intent", () => {
    const state = apply([
      { type: "tool_call", call: { name: "read", args: { path: "a.ts" } } },
      {
        type: "tool_result",
        call: { name: "read", args: { path: "a.ts" } },
        result: { ok: true, output: "a" },
      },
      { type: "tool_call", call: { name: "bash", args: { command: "ls" } } },
      {
        type: "tool_result",
        call: { name: "bash", args: { command: "ls" } },
        result: { ok: true, output: "a.ts" },
      },
    ]);
    const settled = settleRun(state);
    const groups = settled.settled.filter((item) => item.kind === "tool_group");
    expect(groups).toHaveLength(1);
    if (groups[0]?.kind === "tool_group")
      expect(groups[0].calls.map((call) => call.info.name)).toEqual([
        "read",
        "bash",
      ]);
  });

  test("an error keeps the work that led to it", () => {
    const state = notice(
      apply([{ type: "assistant_text_delta", text: "half an answer" }]),
      "Interrupted",
      "error",
    );
    expect(state.settled.map((item) => item.kind)).toEqual([
      "assistant",
      "system",
    ]);
    expect(state.live).toHaveLength(0);
    expect(state.run.phase).toBe("error");
  });

  test("compaction is a settled fact", () => {
    const state = apply([{ type: "compaction", removed: 1 }]);
    expect(state.settled).toContainEqual(
      expect.objectContaining({
        kind: "system",
        variant: "compaction",
        text: "Compacted 1 older item.",
      }),
    );
  });

  test("usage accumulates turns and tokens", () => {
    const state = apply([
      { type: "usage", usage: { inputTokens: 10, outputTokens: 2 } },
      { type: "usage", usage: { inputTokens: 5, outputTokens: 1 } },
    ]);
    expect(state.run.turns).toBe(2);
    expect(state.run.usage).toEqual({ inputTokens: 15, outputTokens: 3 });
  });

  test("statusLine appends a session line", () => {
    const state = statusLine(initialState(config), "theme set to dark");
    expect(state.settled).toHaveLength(1);
    expect(state.settled[0]).toMatchObject({
      kind: "system",
      variant: "info",
      text: "theme set to dark",
    });
  });

  test("a user message is part of the permanent transcript", () => {
    const state = apply([{ type: "user_message", text: "hi" }]);
    expect(state.settled).toContainEqual(
      expect.objectContaining({ kind: "user", text: "hi" }),
    );
  });

  test("200 turns keep settled items and the live tail bounded", () => {
    let state = initialState(config);
    let maxLive = 0;
    let maxSettled = 0;
    let maxLiveText = 0;
    for (let turn = 0; turn < 200; turn += 1) {
      const call = { name: "read", args: { path: `file-${turn}.ts` } };
      const events: AgentEvent[] = [
        { type: "run_start" },
        { type: "user_message", text: `question ${turn}` },
        { type: "assistant_text_delta", text: "checking " },
        { type: "assistant_text_delta", text: `file ${turn}` },
        { type: "tool_call", call },
        {
          type: "tool_result",
          call,
          result: { ok: true, output: `contents ${turn}` },
        },
        { type: "assistant_text_delta", text: `answer ${turn}` },
        {
          type: "run_complete",
          stopReason: "end_turn",
          usage: { inputTokens: 1, outputTokens: 1 },
          durationMs: 1,
          model: "luna",
          contextPercent: 1,
        },
      ];
      for (const event of events) {
        state = reduce(state, event);
        maxLive = Math.max(maxLive, state.live.length);
        maxSettled = Math.max(maxSettled, state.settled.length);
        for (const item of state.live) {
          if (item.kind === "assistant" || item.kind === "reasoning") {
            maxLiveText = Math.max(maxLiveText, item.text.length);
          }
        }
      }
    }
    expect(maxSettled).toBeLessThanOrEqual(MAX_SETTLED_ITEMS);
    expect(state.settled.length).toBeLessThanOrEqual(MAX_SETTLED_ITEMS);
    expect(state.settled.at(-1)).toMatchObject({ kind: "run_summary" });
    expect(state.live).toHaveLength(0);
    expect(maxLive).toBeLessThanOrEqual(MAX_LIVE_ITEMS);
    expect(maxLiveText).toBeLessThanOrEqual(MAX_LIVE_TEXT_CHARS);

    let liveState = reduce(state, { type: "run_start" });
    for (let i = 0; i < 550; i += 1) {
      liveState = reduce(liveState, {
        type: "reasoning_delta",
        text: `thought ${i} `,
      });
      liveState = reduce(liveState, {
        type: "assistant_text_delta",
        text: `reply ${i} `,
      });
    }
    expect(liveState.live.length).toBeLessThanOrEqual(MAX_LIVE_ITEMS);
    expect(liveState.live.at(-1)).toMatchObject({
      kind: "assistant",
      text: "reply 549 ",
    });
    for (const item of liveState.live) {
      if (item.kind === "assistant" || item.kind === "reasoning") {
        expect(item.text.length).toBeLessThanOrEqual(MAX_LIVE_TEXT_CHARS);
      }
    }
  });
});
