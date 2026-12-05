import { isThemeMode, type ThemeMode } from "@morse/ui/theme";
import { KEYS_HINT } from "../approval-labels";
import { withEffect } from "../state/effects";
import {
  COMMANDS,
  COMMAND_HINT,
  canonicalCommand,
  helpText,
} from "../command-help";
import {
  isRunning,
  notice,
  resetTranscript,
  statusLine,
  statusView,
} from "../state/state";
import type { AppState } from "../types";

const STATUS_SHORTCUTS: Readonly<Record<string, string>> = {
  "/usage": "usage",
  "/context": "context",
};

export function applyCommand(
  state: AppState,
  command: string,
): AppState | null {
  if (!command.startsWith("/")) return null;
  const [name = "", ...rest] = command.trim().split(/\s+/);
  const argument = rest.join(" ");

  const canonical = canonicalCommand(name);
  switch (canonical) {
    case "/exit":
      return withEffect(state, { kind: "exit" });
    case "/reset":
      if (isRunning(state)) {
        return state;
      }
      return withEffect(resetTranscript(state), { kind: "resetAgent" });
    case "/help":
      return notice(state, helpText(argument), "warn");
    case "/keys":
      return statusLine(state, KEYS_HINT);
    case "/compact":
      return statusLine(
        state,
        `${statusView(state, "context")} - context compacts automatically at the model limit`,
      );
    case "/resume":
      if (argument === "") {
        return statusLine(state, "usage: /resume <file.jsonl>");
      }
      return withEffect(state, { kind: "resume", file: argument });
    case "/status":
      return statusLine(
        state,
        statusView(state, STATUS_SHORTCUTS[name] ?? argument),
      );
    case "/theme":
      return applyTheme(state, argument);
    case "/models":
      return applyModels(state, argument);
    case "/variants":
      return applyVariants(state, argument);
    case "/connect":
      return withEffect(state, {
        kind: "connectCommand",
        text: `${canonical}${argument === "" ? "" : ` ${argument}`}`,
      });
    default:
      return statusLine(state, `unknown command ${name}. ${COMMAND_HINT}`);
  }
}

/**
 * Completes a leading slash command from the typed prefix. Returns the single
 * match, or null when the prefix is empty, matches nothing, or matches many.
 */
export function completeCommand(text: string): string | null {
  if (!text.startsWith("/")) return null;
  const prefix = text.slice(1);
  const matches = COMMANDS.map((command) => command.name.slice(1)).filter(
    (name) => name.startsWith(prefix),
  );
  if (matches.length !== 1) return null;
  return `/${matches[0]}`;
}

function applyTheme(state: AppState, argument: string): AppState {
  const requested = argument.toLowerCase();
  if (requested === "") return state;
  if (requested !== "auto" && !isThemeMode(requested)) {
    return statusLine(
      state,
      `/theme expects dark, light, or auto, got "${argument}"`,
    );
  }
  const theme: ThemeMode | "auto" = requested === "auto" ? "auto" : requested;
  return withEffect(
    { ...state, ui: { ...state.ui, theme } },
    { kind: "setTheme", theme },
  );
}

function applyModels(state: AppState, argument: string): AppState {
  const ref = argument.trim();
  if (ref === "") return state;
  return withEffect(state, { kind: "useModel", ref, effort: undefined });
}

function applyVariants(state: AppState, argument: string): AppState {
  const [ref, ...rest] = argument.trim().split(/\s+/);
  if (ref === undefined || ref === "") return state;
  const effort = rest.join(" ");
  return withEffect(state, {
    kind: "useModel",
    ref,
    effort: effort === "" ? undefined : effort,
  });
}
