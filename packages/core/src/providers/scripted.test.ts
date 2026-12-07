import { describe, expect, test } from "bun:test";
import type { AccountId, ToolCall } from "../agent/types.ts";
import type { TurnRequest } from "../ports/model.ts";
import { scriptedProvider } from "./scripted.ts";

const ACCOUNT = "scripted-account" as AccountId;

function request(onDelta: TurnRequest["onDelta"] = () => {}): TurnRequest {
  return {
    history: [{ role: "user", text: "go" }],
    model: { slug: "scripted" },
    effort: "medium",
    summaries: false,
    tools: [],
    instructions: "",
    cacheKey: "scripted-key",
    bearer: "",
    account: ACCOUNT,
    signal: new AbortController().signal,
    onDelta,
  };
}

const readCall: ToolCall = { id: "c1", name: "read", args: { path: "a.ts" } };

describe("scriptedProvider", () => {
  test("returns turns in order and tracks remaining steps", async () => {
    const provider = scriptedProvider([
      { text: "first", usage: { inputTokens: 1, outputTokens: 2 } },
      { calls: [readCall], continuation: [{ opaque: true }] },
    ]);
    expect(provider.remaining()).toBe(2);
    const first = await provider.streamTurn(request());
    expect(first.text).toBe("first");
    expect(first.usage).toEqual({ inputTokens: 1, outputTokens: 2 });
    expect(provider.remaining()).toBe(1);
    const second = await provider.streamTurn(request());
    expect(second.calls).toEqual([readCall]);
    expect(second.continuation).toEqual([{ opaque: true }]);
    expect(provider.remaining()).toBe(0);
  });

  test("streams reasoning and text in configured chunks", async () => {
    const deltas: Array<{ kind: "text" | "reasoning"; text: string }> = [];
    const provider = scriptedProvider([
      { reasoning: "abcd", text: "wxyz", chunkSize: 2 },
    ]);
    await provider.streamTurn(request((delta) => deltas.push(delta)));
    expect(deltas).toEqual([
      { kind: "reasoning", text: "ab" },
      { kind: "reasoning", text: "cd" },
      { kind: "text", text: "wx" },
      { kind: "text", text: "yz" },
    ]);
  });

  test("rejects a failed turn without returning an output", async () => {
    const failure = new Error("stream died mid-tool-call");
    const provider = scriptedProvider([{ failure }]);
    await expect(provider.streamTurn(request())).rejects.toThrow(failure);
    expect(provider.outputs()).toEqual([]);
  });

  test("a failTimes turn rejects in place, then serves the same step", async () => {
    const failure = new Error("transient stream failure");
    const provider = scriptedProvider([
      { failTimes: 1, failure, text: "ok" },
      { text: "next" },
    ]);
    await expect(provider.streamTurn(request())).rejects.toThrow(failure);
    expect(provider.remaining()).toBe(2);
    expect((await provider.streamTurn(request())).text).toBe("ok");
    expect(provider.remaining()).toBe(1);
    expect((await provider.streamTurn(request())).text).toBe("next");
  });

  test("assertServed fails while steps remain and passes when drained", async () => {
    const provider = scriptedProvider([{ text: "only" }]);
    expect(() => provider.assertServed()).toThrow(/1.*unserved/);
    await provider.streamTurn(request());
    provider.assertServed();
  });

  test("throws when the script is exhausted", async () => {
    const provider = scriptedProvider([]);
    await expect(provider.streamTurn(request())).rejects.toThrow(
      "no turn at index 0",
    );
  });

  test("records requests and outputs so a session can be replayed", async () => {
    const script = [
      { text: "one", usage: { inputTokens: 3, outputTokens: 4 } },
      { text: "two", calls: [readCall] },
    ] as const;
    const original = scriptedProvider(script);
    await original.streamTurn(request());
    await original.streamTurn(request());
    expect(original.requests()).toHaveLength(2);

    const replay = scriptedProvider(original.outputs());
    const replayed = [
      await replay.streamTurn(request()),
      await replay.streamTurn(request()),
    ];
    expect(replayed).toEqual([...original.outputs()]);
  });
});
