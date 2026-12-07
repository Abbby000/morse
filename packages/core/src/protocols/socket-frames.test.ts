import { describe, expect, test } from "bun:test";
import type { SessionEvent } from "./session";
import {
  createEventFrameDecoder,
  createReplayCursor,
  encodeEventFrame,
  replayAfter,
} from "./socket-frames";

const first: SessionEvent = {
  seq: 1,
  sessionId: "s1",
  ts: "2026-12-07T00:00:00Z",
  type: "turn.accepted",
  data: { text: "first" },
};

const second: SessionEvent = {
  seq: 2,
  sessionId: "s1",
  ts: "2026-12-07T00:00:01Z",
  type: "turn.completed",
  data: { text: "second" },
};

const third: SessionEvent = {
  seq: 3,
  sessionId: "s1",
  ts: "2026-12-07T00:00:02Z",
  type: "turn.accepted",
  data: { text: "third" },
};

describe("NDJSON event framing", () => {
  test("each encoded frame is one newline-terminated line", () => {
    const frame = encodeEventFrame(first);
    expect(frame.endsWith("\n")).toBe(true);
    expect(frame.slice(0, -1).includes("\n")).toBe(false);
    expect(JSON.parse(frame.slice(0, -1))).toEqual(first);
  });

  test("a chunk split mid-frame yields both events in order with no gaps or duplicates", () => {
    const frames = encodeEventFrame(first) + encodeEventFrame(second);
    const cut = Math.floor(frames.indexOf("\n") / 2);
    const decoder = createEventFrameDecoder();

    expect(decoder.push("")).toEqual([]);
    expect(decoder.push(frames.slice(0, cut))).toEqual([]);
    expect(decoder.push(frames.slice(cut))).toEqual([first, second]);
  });

  test("a malformed frame is rejected instead of delivered", () => {
    const decoder = createEventFrameDecoder();
    expect(() => decoder.push("{not json}\n")).toThrow();
    expect(() =>
      decoder.push(
        `${JSON.stringify({ sessionId: "s1", ts: "t", type: "turn.accepted" })}\n`,
      ),
    ).toThrow();
  });
});

describe("replay filtering", () => {
  test("only events with seq greater than lastSeq are replayed", () => {
    const events = [first, second, third];
    expect(replayAfter(events, 0)).toEqual([first, second, third]);
    expect(replayAfter(events, 2)).toEqual([third]);
    expect(replayAfter(events, 3)).toEqual([]);
  });

  test("a cursor fed the same batch twice delivers each event once", () => {
    const cursor = createReplayCursor(1);
    expect(cursor.lastSeq).toBe(1);
    expect(cursor.apply([first, second, third])).toEqual([second, third]);
    expect(cursor.lastSeq).toBe(3);
    expect(cursor.apply([first, second, third])).toEqual([]);
    expect(cursor.apply([third, { ...third, seq: 4 }])).toEqual([
      { ...third, seq: 4 },
    ]);
    expect(cursor.lastSeq).toBe(4);
  });
});
