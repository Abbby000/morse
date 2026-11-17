import { describe, expect, test } from "bun:test";
import type { AgentEvent } from "@morse/core";
import { initialState, reduce, resultLines } from "./ink-app";

const options = { agent: {} as never, model: "luna" };

function apply(events: AgentEvent[]) {
  return events.reduce(reduce, initialState(options));
}

describe("ink reducer", () => {
  test("reasoning deltas build one item that --reasoning can show", () => {
    const state = apply([
      { type: "run_start" },
      { type: "reasoning_delta", text: "checking " },
      { type: "reasoning_delta", text: "the file" },
    ]);
    const items = state.transcript.filter((x) => x.kind === "reasoning");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      text: "checking the file",
      streaming: true,
    });
  });

  test("compaction is visible in the transcript", () => {
    const state = apply([{ type: "compaction", removed: 1 }]);
    expect(state.transcript).toContainEqual(
      expect.objectContaining({
        kind: "system",
        variant: "compaction",
        text: "Compacted 1 older item.",
      }),
    );
  });

  test("assistant deltas append to the same streaming item", () => {
    const state = apply([
      { type: "assistant_text_delta", text: "Hello" },
      { type: "assistant_text_delta", text: " world" },
    ]);
    const items = state.transcript.filter((x) => x.kind === "assistant");
    expect(items).toHaveLength(1);
    expect(items[0]?.text).toBe("Hello world");
  });

  test("a tool result lands on the matching call and clears the active id", () => {
    const call = { name: "read", args: { path: "a.ts" } };
    const state = apply([
      { type: "tool_call", call },
      {
        type: "tool_result",
        call,
        result: { ok: true, output: "line 1" },
      },
    ]);
    const item = state.transcript.find((x) => x.kind === "tool");
    expect(item).toMatchObject({
      call: { phase: "done", result: { ok: true, output: "line 1" } },
    });
    expect(state.run.activeToolId).toBeUndefined();
  });

  test("read results summarize to a line count", () => {
    expect(resultLines("read", { ok: true, output: "a\nb\n" })).toEqual([
      "Read 2 lines",
    ]);
  });

  test("assistant text after reasoning starts a separate item", () => {
    const state = apply([
      { type: "reasoning_delta", text: "hmm" },
      { type: "assistant_text_delta", text: "answer" },
    ]);
    expect(state.transcript.map((x) => x.kind)).toEqual([
      "reasoning",
      "assistant",
    ]);
    expect(state.run.currentReasoningId).toBeUndefined();
  });
});
