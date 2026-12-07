import { expect, test } from "bun:test";
import { parseEventLines, SessionFileError } from "./session-file";

test("one JSONL reader serves replay and resume", () => {
  const events = parseEventLines(
    '{"type":"run_start"}\r\n\n{"type":"run_complete","stopReason":"end_turn"}\r\n',
    "session.jsonl",
  );
  expect(events.map((entry) => entry.event.type)).toEqual([
    "run_start",
    "run_complete",
  ]);
  expect(events.map((entry) => entry.line)).toEqual([1, 3]);
});

test("malformed lines name the file and line", () => {
  expect(() => parseEventLines("{", "bad.jsonl")).toThrow(SessionFileError);
  expect(() => parseEventLines("{", "bad.jsonl")).toThrow("bad.jsonl:1");
});
