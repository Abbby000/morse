import { expect, test } from "bun:test";
import { COMMAND_HINT, canonicalCommand, helpFor } from "../command-help";
import { initialState } from "../state/state";
import type { AppState } from "../types";
import { applyCommand } from "./commands";

function base(): AppState {
  const state = initialState({ model: "luna", cwd: "/demo" });
  return {
    ...state,
    run: {
      ...state.run,
      usage: { inputTokens: 1200, outputTokens: 340 },
      contextPercent: 42,
    },
  };
}

function lastSystemText(state: AppState | null): string {
  const last = state?.settled.at(-1);
  return last?.kind === "system" ? last.text : "";
}

test("/usage prints the saved input and output token totals", () => {
  expect(lastSystemText(applyCommand(base(), "/usage"))).toBe(
    "1.2k in / 340 out",
  );
});

test("/context prints the saved context window percentage", () => {
  expect(lastSystemText(applyCommand(base(), "/context"))).toBe("ctx 42%");
});

test("/keys prints the shortcut legend", () => {
  const legend = lastSystemText(applyCommand(base(), "/keys"));
  expect(legend).toContain("enter send");
  expect(legend).toContain("alt+enter newline");
  expect(legend).toContain("tab complete");
  expect(legend).toContain("ctrl+c stop");
  expect(legend).toContain("ctrl+r reasoning");
});

test("/model selects a model through the /models path", () => {
  expect(applyCommand(base(), "/model luna")?.effects).toEqual([
    { kind: "useModel", ref: "luna", effort: undefined },
  ]);
});

test("/thinking selects effort through the /variants path", () => {
  expect(applyCommand(base(), "/thinking luna high")?.effects).toEqual([
    { kind: "useModel", ref: "luna", effort: "high" },
  ]);
});

test("/provider passes a connect subcommand to the canonical command", () => {
  expect(applyCommand(base(), "/provider status")?.effects).toEqual([
    { kind: "connectCommand", text: "/connect status" },
  ]);
});

test("/compact reports context use and says compaction is automatic", () => {
  const text = lastSystemText(applyCommand(base(), "/compact"));
  expect(text).toContain("ctx 42%");
  expect(text).toContain("compacts automatically");
});

test("/resume without a file shows usage and emits no effect", () => {
  const result = applyCommand(base(), "/resume");
  expect(lastSystemText(result)).toBe("usage: /resume <file.jsonl>");
  expect(result?.effects).toEqual([]);
});

test("/resume with a file emits a resume effect", () => {
  expect(applyCommand(base(), "/resume session.jsonl")?.effects).toEqual([
    { kind: "resume", file: "session.jsonl" },
  ]);
});

test("COMMAND_HINT lists every alias and targeted help resolves them", () => {
  for (const alias of [
    "/quit",
    "/clear",
    "/usage",
    "/context",
    "/model",
    "/thinking",
    "/provider",
  ]) {
    expect(COMMAND_HINT).toContain(alias);
    expect(canonicalCommand(alias)).not.toBe(alias);
  }
  expect(helpFor("model")).toContain("/models [model]");
  expect(helpFor("usage")).toContain("/status [subcommand]");
  expect(lastSystemText(applyCommand(base(), "/modell"))).toContain("/model");
});
