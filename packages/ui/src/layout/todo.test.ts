import { describe, expect, test } from "bun:test";
import {
  todoEmptyMessage,
  todoPaneHeight,
  visibleTodos,
  type TodoItem,
} from "./todo";

const items: TodoItem[] = [
  { text: "first", status: "pending" },
  { text: "second", status: "in_progress" },
  { text: "third", status: "completed" },
  { text: "fourth", status: "cancelled" },
];

describe("todo pane model", () => {
  test("show-done off keeps only pending and in-progress rows", () => {
    expect(visibleTodos(items).map((i) => i.text)).toEqual([
      "first",
      "second",
      "third",
      "fourth",
    ]);
    expect(visibleTodos(items, false).map((i) => i.text)).toEqual([
      "first",
      "second",
    ]);
  });

  test("empty messages count done and cancelled", () => {
    expect(todoEmptyMessage([])).toBe("No todo items.");
    expect(todoEmptyMessage(items)).toBeNull();
    expect(todoEmptyMessage([{ text: "a", status: "completed" }], false)).toBe(
      "All done.",
    );
    expect(todoEmptyMessage([{ text: "a", status: "cancelled" }], false)).toBe(
      "1 cancelled.",
    );
    expect(
      todoEmptyMessage(
        [
          { text: "a", status: "completed" },
          { text: "b", status: "completed" },
          { text: "c", status: "cancelled" },
        ],
        false,
      ),
    ).toBe("2 done. 1 cancelled.");
  });

  test("height clamps to ten rows and fifteen percent of the view", () => {
    expect(todoPaneHeight(4, 100, true)).toBe(0);
    expect(todoPaneHeight(0, 100, false)).toBe(1);
    expect(todoPaneHeight(4, 100, false)).toBe(4);
    expect(todoPaneHeight(30, 100, false)).toBe(10);
    expect(todoPaneHeight(30, 40, false)).toBe(6);
    expect(todoPaneHeight(3, 4, false)).toBe(1);
  });
});
