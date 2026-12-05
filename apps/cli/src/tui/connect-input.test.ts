import { expect, test } from "bun:test";
import { handleConnectInput } from "./connect-input";
import { initialState, openConnect, setConnectBusy } from "./state/state";

const providers = [
  {
    id: "openai",
    label: "OpenAI",
    keyHelpUrl: "https://example.test/keys",
    keyOptional: false,
    models: [],
  },
] as const;

function busyState() {
  const state = openConnect(
    initialState({ model: "m", cwd: "/demo" }),
    { kind: "provider", selected: 0 },
    providers,
  );
  return setConnectBusy(state, true);
}

test("escape cannot close the wizard while a bridge call is pending", () => {
  const next = handleConnectInput(busyState(), {
    kind: "key",
    input: "",
    key: { escape: true },
    now: 0,
  });
  expect(next.connect).not.toBeNull();
  expect(next.connect?.busy).toBe(true);
});

test("paste cannot change the secret while a bridge call is pending", () => {
  const state = setConnectBusy(
    openConnect(
      initialState({ model: "m", cwd: "/demo" }),
      { kind: "secret", providerId: "openai", value: "typed" },
      providers,
    ),
    true,
  );
  const next = handleConnectInput(state, {
    kind: "paste",
    text: "pasted",
    now: 0,
  });
  expect(next.connect?.step).toEqual({
    kind: "secret",
    providerId: "openai",
    value: "typed",
  });
});

test("escape still closes the wizard when idle", () => {
  const state = openConnect(
    initialState({ model: "m", cwd: "/demo" }),
    { kind: "provider", selected: 0 },
    providers,
  );
  const next = handleConnectInput(state, {
    kind: "key",
    input: "",
    key: { escape: true },
    now: 0,
  });
  expect(next.connect).toBeNull();
});
