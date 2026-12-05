import { expect, test } from "bun:test";
import { initialState, openConnect } from "../state/state";
import { endRunState, startRunState } from "./use-run";

const config = { model: "luna", cwd: "/demo" };

const providers = [
  {
    id: "openai",
    label: "OpenAI",
    keyOptional: false,
    models: [],
    keyHelpUrl: "",
  },
] as const;

function busyState() {
  const base = initialState(config);
  return {
    ...base,
    approval: {
      id: "a1",
      request: { command: "bun test", cwd: "/demo" },
      selected: 0,
      choices: ["allow_once", "allow_session", "deny"] as const,
    },
    connect: openConnect(
      base,
      { kind: "provider" as const, selected: 0 },
      providers,
    ).connect,
  };
}

test("starting a run closes a pending approval and connect overlay", () => {
  const next = startRunState(busyState(), "  hello  ");
  expect(next.approval).toBeNull();
  expect(next.connect).toBeNull();
  expect(next.composer.locked).toBe(true);
  expect(next.run.phase).toBe("thinking");
  expect(next.history.entries.at(-1)).toBe("hello");
});

test("an empty prompt leaves the overlays for the caller to handle", () => {
  const state = busyState();
  expect(startRunState(state, "   ")).toBe(state);
});

test("finishing a run clears the interrupt window", () => {
  const base = initialState(config);
  const interrupted = {
    ...base,
    ui: { ...base.ui, lastInterruptAt: 1_234 },
  };
  const next = endRunState(interrupted, true);
  expect(next.ui.lastInterruptAt).toBeNull();
  expect(next.run.phase).toBe("cancelled");
  expect(next.composer.locked).toBe(false);
});

test("finishing a normal run keeps its completed phase", () => {
  const base = initialState(config);
  const completed = {
    ...base,
    run: { ...base.run, phase: "completed" as const },
  };
  expect(endRunState(completed, false).run.phase).toBe("completed");
});
