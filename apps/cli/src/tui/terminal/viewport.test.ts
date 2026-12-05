import { expect, test } from "bun:test";
import type { TranscriptItem } from "../types";
import {
  transcriptCapacity,
  transcriptLines,
  windowTranscript,
} from "./viewport";

const items: readonly TranscriptItem[] = Array.from(
  { length: 8 },
  (_, index) => ({
    id: String(index),
    kind: "system",
    variant: "info",
    text: `message ${index}`,
    ts: 0,
  }),
);

test("transcript capacity leaves room for the chrome", () => {
  expect(transcriptCapacity(24)).toBe(19);
  expect(transcriptCapacity(4)).toBe(1);
});

test("transcript capacity reserves the active phase row", () => {
  expect(transcriptCapacity(24, 1)).toBe(18);
  expect(transcriptCapacity(9, 1)).toBe(3);
});

test("the window keeps the newest items that fit the viewport", () => {
  const window = windowTranscript(items, transcriptLines, 6, 0);
  expect(window.items.map((item) => item.id)).toEqual(["5", "6", "7"]);
  expect(window.hiddenOlder).toBe(5);
});

test("scrolling back brings older items into view", () => {
  const newest = windowTranscript(items, transcriptLines, 6, 0);
  const older = windowTranscript(items, transcriptLines, 6, 1);
  expect(older.items.map((item) => item.id)).toEqual(["4", "5", "6"]);
  expect(older.hiddenOlder).toBeLessThan(newest.hiddenOlder);
});

test("an oversized item never leaves an empty window", () => {
  const window = windowTranscript(items, transcriptLines, 1, 0);
  expect(window.items.map((item) => item.id)).toEqual(["7"]);
});

const userTurn: readonly TranscriptItem[] = [
  {
    id: "user",
    kind: "user",
    text: "question",
    ts: 0,
  },
  {
    id: "assistant",
    kind: "assistant",
    text: "answer",
    streaming: true,
    ts: 0,
  },
];

test("a pinned user turn stays visible while its reply fits", () => {
  const window = windowTranscript(userTurn, transcriptLines, 8, 0, 0);
  expect(window.items.map((item) => item.id)).toEqual(["user", "assistant"]);
  expect(window.hiddenOlder).toBe(0);
});

test("the pin is dropped when the reply no longer fits", () => {
  const window = windowTranscript(userTurn, transcriptLines, 4, 0, 0);
  expect(window.items.map((item) => item.id)).toEqual(["assistant"]);
  expect(window.hiddenOlder).toBe(1);
});

test("scrolling ignores the pin", () => {
  const window = windowTranscript(items, transcriptLines, 6, 1, 0);
  expect(window.items.map((item) => item.id)).toEqual(["4", "5", "6"]);
});
