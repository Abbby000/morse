import { expect, test } from "bun:test";
import { byPriority } from "./priority";

test("byPriority sorts by descending priority then id", () => {
  const items = [
    { id: "b", priority: 2 },
    { id: "a", priority: 2 },
    { id: "z", priority: 9 },
  ];
  expect([...items].sort(byPriority).map((item) => item.id)).toEqual([
    "z",
    "a",
    "b",
  ]);
});
