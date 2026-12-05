import { expect, test } from "bun:test";
import {
  APPROVAL_HINT,
  APPROVAL_LABEL,
  APPROVAL_ORDER,
} from "../approval-labels";
import { initialState } from "../state/state";
import type { AppState, KeyLike } from "../types";
import { handleInput } from "./";
import { slashMenu } from "./slash";

function base(): AppState {
  return initialState({ model: "m", cwd: "/demo" });
}

function type(state: AppState, text: string): AppState {
  return handleInput(state, { kind: "key", input: text, key: {}, now: 1000 });
}

function press(state: AppState, key: KeyLike): AppState {
  return handleInput(state, { kind: "key", input: "", key, now: 1000 });
}

test("slash filtering ignores the case of the typed prefix", () => {
  const state = type(base(), "/HE");
  expect(slashMenu(state)?.items.map((item) => item.command)).toContain(
    "/help",
  );
  expect(press(state, { tab: true }).composer.text).toBe("/help");
});

test("slash prefix filtering matches command aliases", () => {
  const quit = type(base(), "/qu");
  expect(slashMenu(quit)?.items.map((item) => item.command)).toContain("/quit");
  expect(press(quit, { tab: true }).composer.text).toBe("/quit");

  const clear = type(base(), "/CL");
  expect(slashMenu(clear)?.items.map((item) => item.command)).toContain(
    "/clear",
  );
  expect(press(clear, { tab: true }).composer.text).toBe("/clear");
});

function withApproval(): AppState {
  const state = base();
  return {
    ...state,
    approval: {
      id: "approval-1",
      request: { command: "bun test", cwd: "/demo" },
      selected: 0,
      choices: APPROVAL_ORDER,
    },
  };
}

test("approval labels expose the digit that selects each choice", () => {
  const approval = withApproval();
  for (const choice of APPROVAL_ORDER) {
    const digit = APPROVAL_LABEL[choice].digit;
    const next = handleInput(approval, {
      kind: "key",
      input: String(digit),
      key: {},
      now: 1000,
    });
    expect(next.effects).toContainEqual({
      kind: "resolveApproval",
      id: "approval-1",
      choice,
      remember: choice === "allow_session",
      command: "bun test",
    });
  }
});

test("approval order follows the label digits", () => {
  const digits = APPROVAL_ORDER.map((choice) => APPROVAL_LABEL[choice].digit);
  expect(digits).toEqual([...digits].sort((a, b) => a - b));
  expect(APPROVAL_ORDER[APPROVAL_LABEL.allow_once.digit - 1]).toBe(
    "allow_once",
  );
  expect(APPROVAL_HINT).toContain(
    `${Math.min(...digits)}-${Math.max(...digits)} pick`,
  );
});
