import { expect, test } from "bun:test";
import { initialState } from "../state/state";
import { applyCommand } from "./commands";

const base = () => initialState({ model: "m", cwd: "/demo" });

test("/quit emits the same exit effect as /exit", () => {
  expect(applyCommand(base(), "/quit")?.effects).toEqual([{ kind: "exit" }]);
});

test("/clear emits the same reset effect as /reset", () => {
  const cleared = applyCommand(base(), "/clear");
  expect(cleared?.effects).toEqual([{ kind: "resetAgent" }]);
  expect(cleared?.settled).toHaveLength(0);
});

test("/help with a topic prints only that command", () => {
  const state = applyCommand(base(), "/help status");
  expect(state?.settled[0]).toMatchObject({
    kind: "system",
    text: expect.stringContaining("/status [subcommand]"),
  });
});
