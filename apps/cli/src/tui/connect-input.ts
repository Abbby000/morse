import { applyEdit } from "./input/edits";
import { closeConnect, setConnectMessage, setConnectStep } from "./state";
import type { AppState, Effect, InputEvent, KeyLike } from "./types";

export function handleConnectInput(
  state: AppState,
  event: InputEvent,
): AppState {
  const overlay = state.connect;
  if (overlay === null) return state;

  if (overlay.busy) return state;

  if (event.kind === "paste") {
    if (overlay.step.kind !== "secret") return state;
    const value = `${overlay.step.value}${event.text.replace(/[\r\n]+/g, " ")}`;
    return setConnectStep(state, { ...overlay.step, value });
  }

  if (event.key.escape) return closeConnect(state);

  switch (overlay.step.kind) {
    case "provider":
      return providerInput(state, event.input, event.key);
    case "secret":
      return secretInput(state, event.input, event.key);
    case "model":
      return modelInput(state, event.input, event.key);
  }
}

function providerInput(state: AppState, input: string, key: KeyLike): AppState {
  const overlay = state.connect;
  if (overlay === null || overlay.step.kind !== "provider") return state;
  const count = overlay.providers.length;
  if (count === 0) return state;

  const moved = moveIndex(overlay.step.selected, count, key);
  if (moved !== overlay.step.selected) {
    return setConnectStep(state, { kind: "provider", selected: moved });
  }
  const picked = digitIndex(input, key, count);
  if (picked !== undefined) {
    return setConnectStep(state, { kind: "provider", selected: picked });
  }
  if (key.return) {
    const provider = overlay.providers[overlay.step.selected];
    if (provider === undefined) return state;
    if (provider.keyOptional) {
      return withEffect(state, {
        kind: "connectAddKey",
        provider: provider.id,
        secret: "",
      });
    }
    return setConnectStep(state, {
      kind: "secret",
      providerId: provider.id,
      value: "",
    });
  }
  return state;
}

function secretInput(state: AppState, input: string, key: KeyLike): AppState {
  const overlay = state.connect;
  if (overlay === null || overlay.step.kind !== "secret") return state;

  if (key.return) {
    const secret = overlay.step.value.trim();
    if (secret === "")
      return setConnectMessage(state, "enter an API key first");
    return withEffect(state, {
      kind: "connectAddKey",
      provider: overlay.step.providerId,
      secret,
    });
  }
  if (key.backspace) {
    return setConnectStep(state, {
      ...overlay.step,
      value: applyEdit(
        { text: overlay.step.value, cursor: overlay.step.value.length },
        { kind: "backspace" },
      ).text,
    });
  }
  if (key.delete || isNavigationKey(key)) return state;
  if (key.ctrl === true || key.meta === true) return state;
  const text = printableText(input);
  if (text === "") return state;
  return setConnectStep(state, {
    ...overlay.step,
    value: `${overlay.step.value}${text}`,
  });
}

function modelInput(state: AppState, input: string, key: KeyLike): AppState {
  const overlay = state.connect;
  if (overlay === null || overlay.step.kind !== "model") return state;
  const count = overlay.step.models.length;
  if (count === 0) return state;

  const moved = moveIndex(overlay.step.selected, count, key);
  if (moved !== overlay.step.selected) {
    return setConnectStep(state, { ...overlay.step, selected: moved });
  }
  const picked = digitIndex(input, key, count);
  if (picked !== undefined) {
    return setConnectStep(state, { ...overlay.step, selected: picked });
  }
  if (key.return) {
    const model = overlay.step.models[overlay.step.selected];
    return model === undefined
      ? state
      : withEffect(state, { kind: "connectUseModel", ref: model.ref });
  }
  return state;
}

function moveIndex(selected: number, count: number, key: KeyLike): number {
  if (key.upArrow) return (selected - 1 + count) % count;
  if (key.downArrow || key.tab) return (selected + 1) % count;
  return selected;
}

function digitIndex(
  input: string,
  key: KeyLike,
  count: number,
): number | undefined {
  if (key.ctrl === true || key.meta === true) return undefined;
  if (!/^[1-9]$/.test(input)) return undefined;
  const index = Number(input) - 1;
  return index < count ? index : undefined;
}

function isNavigationKey(key: KeyLike): boolean {
  return (
    key.upArrow === true ||
    key.downArrow === true ||
    key.leftArrow === true ||
    key.rightArrow === true ||
    key.home === true ||
    key.end === true ||
    key.tab === true ||
    key.delete === true
  );
}

function printableText(input: string): string {
  let text = "";
  for (const char of input) {
    const code = char.codePointAt(0) ?? 0;
    if (code >= 32 && code !== 127) text += char;
  }
  return text;
}

function withEffect(state: AppState, effect: Effect): AppState {
  return { ...state, effects: [...state.effects, effect] };
}
