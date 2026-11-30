import { THEMES } from "@morse/ui";

export type SlashOption = {
  readonly value: string;
  readonly label: string;
  readonly summary: string;
};

export type SlashParent = "/theme" | "/status" | "/models" | "/variants";

export type CommandInfo = {
  readonly name: string;
  readonly usage: string;
  readonly summary: string;
  readonly subcommands: readonly SlashOption[] | null;
};

const THEME_OPTIONS: readonly SlashOption[] = [
  ...Object.keys(THEMES).map((mode) => ({
    value: mode,
    label: mode,
    summary: mode === "dark" ? "fixed dark palette" : "fixed light palette",
  })),
  { value: "auto", label: "auto", summary: "terminal background" },
];

const STATUS_OPTIONS: readonly SlashOption[] = [
  {
    value: "all",
    label: "all",
    summary: "model, folder, tokens, context",
  },
  {
    value: "session",
    label: "session",
    summary: "model, folder, phase, and turns",
  },
  { value: "usage", label: "usage", summary: "input and output tokens" },
  { value: "context", label: "context", summary: "context window used" },
];

export const COMMANDS: readonly CommandInfo[] = [
  {
    name: "/reset",
    usage: "/reset",
    summary: "clear the conversation",
    subcommands: null,
  },
  {
    name: "/help",
    usage: "/help",
    summary: "show these commands",
    subcommands: null,
  },
  {
    name: "/status",
    usage: "/status [subcommand]",
    summary: "show session details",
    subcommands: STATUS_OPTIONS,
  },
  {
    name: "/theme",
    usage: "/theme [subcommand]",
    summary: "change the palette",
    subcommands: THEME_OPTIONS,
  },
  {
    name: "/models",
    usage: "/models [model]",
    summary: "select a model",
    subcommands: null,
  },
  {
    name: "/variants",
    usage: "/variants [model] [variant]",
    summary: "select model thinking",
    subcommands: null,
  },
  {
    name: "/connect",
    usage: "/connect [subcommand]",
    summary: "open provider setup when the host supports it",
    subcommands: null,
  },
  {
    name: "/exit",
    usage: "/exit",
    summary: "quit morse",
    subcommands: null,
  },
];

export function subcommands(parent: SlashParent): readonly SlashOption[] {
  return COMMANDS.find((command) => command.name === parent)?.subcommands ?? [];
}

export function subcommandValues(parent: SlashParent): readonly string[] {
  return subcommands(parent).map((option) => option.value);
}

export const COMMAND_HINT = COMMANDS.map((command) => command.name).join(" · ");

export function helpText(): string {
  return COMMANDS.map(
    (command) => `${command.usage.padEnd(28)}${command.summary}`,
  ).join("\n");
}
