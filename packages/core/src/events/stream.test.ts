import { expect, test } from "bun:test";
import { createEventLog } from "./stream";

test("append assigns strictly monotonic seqs starting at 1", () => {
  const log = createEventLog<string>();
  expect(log.append("a")).toEqual({ seq: 1, event: "a" });
  expect(log.append("b")).toEqual({ seq: 2, event: "b" });
  expect(log.append("c")).toEqual({ seq: 3, event: "c" });
});

test("replay(sinceSeq) returns exactly later events in order", () => {
  const log = createEventLog<string>();
  log.append("a");
  log.append("b");
  log.append("c");

  expect(log.replay(0)).toEqual([
    { seq: 1, event: "a" },
    { seq: 2, event: "b" },
    { seq: 3, event: "c" },
  ]);
  expect(log.replay(1)).toEqual([
    { seq: 2, event: "b" },
    { seq: 3, event: "c" },
  ]);
  expect(log.replay(2)).toEqual([{ seq: 3, event: "c" }]);
});

test("replay at or beyond the head is empty", () => {
  const log = createEventLog<string>();
  log.append("a");

  expect(log.replay(1)).toEqual([]);
  expect(log.replay(99)).toEqual([]);
});

test("subscribe invokes the listener on append; unsubscribe stops it", () => {
  const log = createEventLog<string>();
  const seen: { seq: number; event: string }[] = [];
  const unsubscribe = log.subscribe((sequenced) => seen.push(sequenced));

  log.append("a");
  unsubscribe();
  log.append("b");

  expect(seen).toEqual([{ seq: 1, event: "a" }]);
  expect(log.replay(0)).toEqual([
    { seq: 1, event: "a" },
    { seq: 2, event: "b" },
  ]);
});
