import { expect, test } from "bun:test";
import { session } from "./classic/session";
import { reloadModule } from "./hot";

test("reloading the renderer swaps it without losing the run state", async () => {
  const turns = session.turns;
  const atLineStart = session.atLineStart;
  session.turns = 3;
  session.atLineStart = false;
  const before = session.render;

  try {
    const reloaded = await reloadModule("render.ts", () => {});

    expect(reloaded).toBe(true);
    expect(session.render).not.toBe(before);
    expect(session.turns).toBe(3);
    expect(session.atLineStart).toBe(false);
  } finally {
    session.turns = turns;
    session.atLineStart = atLineStart;
  }
});

test("reloading the style keeps the same slot object", async () => {
  const style = (await import("./classic/session")).style;
  const before = style.dim;
  const reloaded = await reloadModule("format.ts", () => {});
  expect(reloaded).toBe(true);
  expect(style.dim).not.toBe(before);
});

test("a file that is not a module leaves the running code alone", async () => {
  const messages: string[] = [];
  const reloaded = await reloadModule("notes.md", (what) =>
    messages.push(what),
  );
  expect(reloaded).toBe(false);
  expect(messages.length).toBe(0);
});

test("a module that cannot be swapped says a restart is needed", async () => {
  const messages: string[] = [];
  const reloaded = await reloadModule("main.ts", (what) => messages.push(what));
  expect(reloaded).toBe(false);
  expect(messages[0]).toContain("restart");
});
