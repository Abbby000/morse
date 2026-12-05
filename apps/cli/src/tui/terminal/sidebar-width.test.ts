import { expect, test } from "bun:test";
import { sidebarWidth } from "./sidebar-width";

test("the stick takes two ninths of the terminal width", () => {
  expect(sidebarWidth(80)).toBe(18);
  expect(sidebarWidth(45)).toBe(10);
  expect(sidebarWidth(40)).toBe(9);
});

test("the stick never disappears on a narrow terminal", () => {
  expect(sidebarWidth(1)).toBe(1);
  expect(sidebarWidth(4)).toBe(1);
});
