import { expect, test } from "bun:test";
import { renderToString } from "ink";
import { TodoPane } from "./todo-pane";

function plain(text: string): string {
  return text.replace(/\u001b\[[0-9;]*m/g, "");
}

test("the todo pane draws one icon row per visible item", () => {
  const out = plain(
    renderToString(
      <TodoPane
        items={[
          { text: "first", status: "pending" },
          { text: "second", status: "in_progress" },
          { text: "third", status: "completed" },
          { text: "fourth", status: "cancelled" },
        ]}
      />,
      { columns: 80 },
    ),
  );
  expect(out).toContain("○ first");
  expect(out).toContain("▶ second");
  expect(out).toContain("√ third");
  expect(out).toContain("× fourth");
});

test("the todo pane honors show-done and the empty state", () => {
  const hiddenDone = plain(
    renderToString(
      <TodoPane
        items={[{ text: "done one", status: "completed" }]}
        showDone={false}
      />,
      { columns: 80 },
    ),
  );
  expect(hiddenDone).toContain("All done.");
  expect(hiddenDone).not.toContain("done one");
  const empty = plain(renderToString(<TodoPane items={[]} />, { columns: 80 }));
  expect(empty).toContain("No todo items.");
});
