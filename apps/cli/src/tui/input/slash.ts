import { formatTokens } from "@morse/ui/format";
import {
  COMMANDS,
  subcommands,
  type CommandInfo,
  type SlashParent,
} from "../command-help";
import type { AppState, SlashCatalog, SlashState } from "../types";

export type SlashMenuItem = {
  readonly key: string;
  readonly label: string;
  readonly summary: string;
  readonly command: string;
  readonly open: boolean;
};

export type SlashMenu = {
  readonly title: string;
  readonly items: readonly SlashMenuItem[];
  readonly selected: number;
};

type SlashContext =
  | { readonly kind: "commands"; readonly prefix: string }
  | {
      readonly kind: "subcommands";
      readonly parent: SlashParent;
      readonly prefix: string;
    }
  | {
      readonly kind: "variants";
      readonly model: string;
      readonly prefix: string;
    };

const PARENTS: readonly SlashParent[] = [
  "/theme",
  "/status",
  "/models",
  "/variants",
];

export function isSlashParent(name: string): name is SlashParent {
  return PARENTS.some((parent) => parent === name);
}

/** Commands and aliases that match the draft while it is a bare name. */
export function slashMatches(text: string): readonly CommandInfo[] {
  if (!text.startsWith("/")) return [];
  const prefix = text.slice(1).toLowerCase();
  if (/\s/.test(prefix)) return [];
  const canonical = COMMANDS.filter((command) =>
    command.name.slice(1).startsWith(prefix),
  );
  const aliases = COMMANDS.flatMap((command) =>
    (command.aliases ?? [])
      .filter(
        (alias) =>
          alias.slice(1).startsWith(prefix) &&
          !(command.subcommands ?? []).some(
            (option) => option.value === alias.slice(1),
          ),
      )
      .map((alias) => ({ ...command, name: alias, usage: alias })),
  );
  return [...canonical, ...aliases];
}

function clamp(selected: number, length: number): number {
  return Math.min(Math.max(selected, 0), length - 1);
}

function commandItems(text: string): readonly SlashMenuItem[] {
  return slashMatches(text).map((command) => ({
    key: command.name,
    label: command.usage,
    summary: command.summary,
    command: command.name,
    open: isSlashParent(command.name),
  }));
}

function staticItems(
  parent: SlashParent,
  prefix: string,
  state: AppState,
): readonly SlashMenuItem[] {
  return subcommands(parent)
    .filter((option) => option.value.startsWith(prefix))
    .map((option) => ({
      key: `${parent} ${option.value}`,
      label: option.label,
      summary:
        parent === "/theme" && option.value === state.ui.theme
          ? `${option.summary} · current`
          : option.summary,
      command: option.value,
      open: false,
    }));
}

function modelItems(
  catalog: SlashCatalog,
  prefix: string,
  open: boolean,
  activeRef: string | null,
): readonly SlashMenuItem[] {
  return catalog.models
    .filter((model) => model.ref.toLowerCase().startsWith(prefix))
    .map((model) => ({
      key: model.ref,
      label: model.displayName,
      summary:
        `${model.providerId} · ${formatTokens(model.contextWindow)} ctx` +
        (model.ref === activeRef ? " · current" : ""),
      command: model.ref,
      open,
    }));
}

function variantItems(
  catalog: SlashCatalog,
  ref: string,
  prefix: string,
  effort: string | undefined,
): readonly SlashMenuItem[] {
  const model = catalog.models.find((item) => item.ref === ref);
  if (model === undefined) return [];
  return model.reasoningLevels
    .filter((value) => value.startsWith(prefix))
    .map((value) => ({
      key: `${ref} ${value}`,
      label: value,
      summary: `${value} thinking${effort === value ? " · current" : ""}`,
      command: value,
      open: false,
    }));
}

function contextFor(text: string, catalog: SlashCatalog): SlashContext | null {
  if (!text.startsWith("/")) return null;
  if (text.startsWith("/variants ")) {
    const rest = text.slice("/variants ".length);
    const [first = "", second] = rest.split(/\s+/);
    const model = catalog.models.find((item) => item.ref === first);
    if (model !== undefined && (rest.endsWith(" ") || second !== undefined)) {
      return {
        kind: "variants",
        model: model.ref,
        prefix: rest.endsWith(" ") ? "" : (second ?? ""),
      };
    }
    return {
      kind: "subcommands",
      parent: "/variants",
      prefix: first.toLowerCase(),
    };
  }
  for (const parent of PARENTS) {
    if (text === parent) {
      return { kind: "subcommands", parent, prefix: "" };
    }
    if (text.startsWith(`${parent} `)) {
      const typed = text.slice(parent.length + 1);
      if (/\s/.test(typed)) return null;
      return { kind: "subcommands", parent, prefix: typed.toLowerCase() };
    }
  }
  return { kind: "commands", prefix: text.slice(1).toLowerCase() };
}

function itemsFor(
  state: AppState,
  context: SlashContext,
): readonly SlashMenuItem[] {
  switch (context.kind) {
    case "commands":
      return commandItems(state.composer.text);
    case "subcommands": {
      const activeRef =
        state.catalog.models.find((model) => model.active)?.ref ?? null;
      if (context.parent === "/models" || context.parent === "/variants") {
        return modelItems(
          state.catalog,
          context.prefix,
          context.parent === "/variants",
          activeRef,
        );
      }
      return staticItems(context.parent, context.prefix, state);
    }
    case "variants":
      return variantItems(
        state.catalog,
        context.model,
        context.prefix.toLowerCase(),
        state.session.effort,
      );
  }
}

function titleFor(state: AppState, context: SlashContext): string {
  if (context.kind === "commands") return "commands";
  if (context.kind === "variants") {
    return (
      state.catalog.models.find((model) => model.ref === context.model)
        ?.displayName ?? "variants"
    );
  }
  return context.parent.slice(1);
}

function commandFor(
  _state: AppState,
  context: SlashContext,
  item: SlashMenuItem,
): string {
  if (context.kind === "commands") return item.command;
  if (context.kind === "subcommands")
    return `${context.parent} ${item.command}`;
  return `/variants ${context.model} ${item.command}`;
}

function canShow(state: AppState): boolean {
  return (
    state.slash !== null &&
    !state.composer.locked &&
    state.composer.cursor === state.composer.text.length &&
    state.approval === null &&
    state.connect === null
  );
}

/** The menu a person can see and move through right now. */
export function slashMenu(state: AppState): SlashMenu | null {
  if (!canShow(state)) return null;
  const context = contextFor(state.composer.text, state.catalog);
  if (context === null) return null;
  const items = itemsFor(state, context);
  if (items.length === 0) return null;
  return {
    title: titleFor(state, context),
    items: items.map((item) => ({
      ...item,
      command: commandFor(state, context, item),
    })),
    selected: clamp(state.slash?.selected ?? 0, items.length),
  };
}

function matchesState(slash: SlashState, context: SlashContext): boolean {
  if (slash.kind === "commands") return context.kind === "commands";
  if (slash.kind === "subcommands") {
    return context.kind === "subcommands" && slash.parent === context.parent;
  }
  return context.kind === "variants" && slash.model === context.model;
}

function sameContext(slash: SlashState, next: SlashState): boolean {
  if (slash.kind !== next.kind) return false;
  if (slash.kind === "commands") return true;
  if (slash.kind === "subcommands" && next.kind === "subcommands") {
    return slash.parent === next.parent;
  }
  if (slash.kind === "variants" && next.kind === "variants") {
    return slash.model === next.model;
  }
  return false;
}

function closeSlash(state: AppState): AppState {
  return state.slash === null ? state : { ...state, slash: null };
}

/** Open, filter, or close the menu after the draft changes. */
export function syncSlash(state: AppState): AppState {
  if (
    state.composer.locked ||
    state.composer.cursor !== state.composer.text.length ||
    state.approval !== null ||
    state.connect !== null
  ) {
    return closeSlash(state);
  }
  const context = contextFor(state.composer.text, state.catalog);
  if (context === null) return closeSlash(state);
  const items = itemsFor(state, context);
  if (items.length === 0) return closeSlash(state);
  const selected =
    state.slash !== null && matchesState(state.slash, context)
      ? clamp(state.slash.selected, items.length)
      : 0;
  const next: SlashState =
    context.kind === "commands"
      ? { kind: "commands", selected }
      : context.kind === "subcommands"
        ? { kind: "subcommands", parent: context.parent, selected }
        : { kind: "variants", model: context.model, selected };
  if (
    state.slash !== null &&
    sameContext(state.slash, next) &&
    selected === state.slash.selected
  ) {
    return state;
  }
  return { ...state, slash: next };
}
