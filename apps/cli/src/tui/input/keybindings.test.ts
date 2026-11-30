import { expect, test } from "bun:test";
import { decodeKey } from "./keys";

test("ctrl+d deletes the character under the cursor", () => {
  expect(decodeKey("d", { ctrl: true })).toEqual({
    kind: "edit",
    op: { kind: "deleteForward" },
  });
});

test("ctrl+f and ctrl+b move the cursor one character", () => {
  expect(decodeKey("f", { ctrl: true })).toEqual({
    kind: "edit",
    op: { kind: "moveRight" },
  });
  expect(decodeKey("b", { ctrl: true })).toEqual({
    kind: "edit",
    op: { kind: "moveLeft" },
  });
});

test("ctrl+p and ctrl+n walk history", () => {
  expect(decodeKey("p", { ctrl: true })).toEqual({
    kind: "history",
    direction: -1,
  });
  expect(decodeKey("n", { ctrl: true })).toEqual({
    kind: "history",
    direction: 1,
  });
});

test("existing ctrl bindings keep their meaning", () => {
  expect(decodeKey("c", { ctrl: true })).toEqual({ kind: "interrupt" });
  expect(decodeKey("a", { ctrl: true })).toEqual({
    kind: "edit",
    op: { kind: "moveBufferStart" },
  });
});
