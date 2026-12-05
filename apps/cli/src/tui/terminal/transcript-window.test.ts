import { expect, test } from "bun:test";
import { beginRun, finishRun } from "../input";
import { initialState, reduce } from "../state/state";
import {
  transcriptWindowFor,
  visibleTranscriptItems,
} from "./transcript-window";
import type { TranscriptItem } from "../types";

function complete(s: ReturnType<typeof initialState>) {
  return reduce(s, {
    type: "run_complete",
    stopReason: "end_turn",
    usage: { inputTokens: 10, outputTokens: 10 },
    durationMs: 100,
    model: "luna",
    contextPercent: 1,
  });
}

function turn(
  state: ReturnType<typeof initialState>,
  prompt: string,
  answer: string,
) {
  let next = finishRun(beginRun(state, prompt));
  next = reduce(next, { type: "run_start" });
  next = reduce(next, { type: "user_message", text: prompt });
  next = reduce(next, { type: "assistant_text_delta", text: answer });
  return complete(next);
}

function texts(items: readonly TranscriptItem[]): string[] {
  return items.flatMap((item) =>
    item.kind === "user" || item.kind === "assistant" ? [item.text] : [],
  );
}

test("a second turn keeps the first question and answer in the window", () => {
  let state = turn(
    initialState({ model: "luna", cwd: "C:/demo" }),
    "question one",
    "answer one",
  );
  state = turn(state, "question two", "answer two");

  expect(visibleTranscriptItems(state)).toHaveLength(4);
  const window = transcriptWindowFor(state, 32);
  expect(texts(window.items)).toEqual([
    "question one",
    "answer one",
    "question two",
    "answer two",
  ]);
});

test("scrolling still reaches older turns when capacity is tight", () => {
  let state = turn(
    initialState({ model: "luna", cwd: "C:/demo" }),
    "question one",
    "answer one",
  );
  state = turn(state, "question two", "answer two");
  state = { ...state, viewport: { offset: 2 } };

  const window = transcriptWindowFor(state, 12);
  expect(window.hiddenOlder).toBeLessThan(2);
  expect(texts(window.items)).not.toContain("answer two");
});
