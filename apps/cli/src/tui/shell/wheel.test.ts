import { expect, test } from "bun:test";
import { wheelDirection } from "./wheel";

test("SGR wheel up and down map to page keys", () => {
  expect(wheelDirection("\u001b[<64;4;2M")).toBe("up");
  expect(wheelDirection("\u001b[<65;4;2M")).toBe("down");
});

test("SGR button release is not a scroll", () => {
  expect(wheelDirection("\u001b[<64;4;2m")).toBeNull();
});

test("legacy wheel sequences map to page keys", () => {
  expect(wheelDirection("\u001b[M`")).toBe("up");
  expect(wheelDirection("\u001b[Ma")).toBe("down");
});

test("horizontal wheel and ordinary clicks do not scroll", () => {
  expect(wheelDirection("\u001b[<6;4;2M")).toBeNull();
  expect(wheelDirection("\u001b[<7;4;2M")).toBeNull();
  expect(wheelDirection("\u001b[<0;4;2M")).toBeNull();
});

test("the last wheel event in a chunk wins", () => {
  expect(wheelDirection("\u001b[<64;4;2M\u001b[<65;4;2M")).toBe("down");
});
