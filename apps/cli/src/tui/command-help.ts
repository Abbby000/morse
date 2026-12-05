import { THEMES } from "@morse/ui/theme";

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
  readonly aliases?: readonly string[];
};

export function canonicalCommand(name: string): string {
  const match = COMMANDS.find(
    (command) =>
      command.name === name || (command.aliases ?? []).includes(name),
  );
  return match?.name ?? name;
}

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
    aliases: ["/clear"],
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
    aliases: ["/usage", "/context"],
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
    aliases: ["/model"],
  },
  {
    name: "/variants",
    usage: "/variants [model] [variant]",
    summary: "select model thinking",
    subcommands: null,
    aliases: ["/thinking"],
  },
  {
    name: "/connect",
    usage: "/connect [subcommand]",
    summary: "open provider setup when the host supports it",
    subcommands: null,
    aliases: ["/provider"],
  },
  {
    name: "/exit",
    usage: "/exit",
    summary: "quit morse",
    subcommands: null,
    aliases: ["/quit"],
  },
  {
    name: "/keys",
    usage: "/keys",
    summary: "show keyboard shortcuts",
    subcommands: null,
  },
  {
    name: "/compact",
    usage: "/compact",
    summary: "show context use; compaction runs automatically",
    subcommands: null,
  },
  {
    name: "/resume",
    usage: "/resume <file.jsonl>",
    summary: "continue a recorded session",
    subcommands: null,
  },
];

export function subcommands(parent: SlashParent): readonly SlashOption[] {
  return COMMANDS.find((command) => command.name === parent)?.subcommands ?? [];
}

export function subcommandValues(parent: SlashParent): readonly string[] {
  return subcommands(parent).map((option) => option.value);
}

export const COMMAND_HINT = COMMANDS.flatMap((command) => [
  command.name,
  ...(command.aliases ?? []),
]).join(" · ");

export function helpFor(topic: string): string | null {
  const normalized = topic.trim().toLowerCase();
  if (normalized === "") return null;
  const name = normalized.startsWith("/") ? normalized : `/${normalized}`;
  const command = COMMANDS.find(
    (entry) => entry.name === canonicalCommand(name),
  );
  if (command === undefined) return null;
  const details = [
    `${command.usage} - ${command.summary}`,
    ...(command.subcommands ?? []).map(
      (option) => `  ${option.value.padEnd(10)}${option.summary}`,
    ),
  ];
  return details.join("\n");
}

export function helpText(topic?: string): string {
  if (topic !== undefined && topic.trim() !== "") {
    const targeted = helpFor(topic);
    if (targeted !== null) return targeted;
    return `no help for ${topic.trim()}\n${helpText()}`;
  }
  return COMMANDS.map(
    (command) => `${command.usage.padEnd(28)}${command.summary}`,
  ).join("\n");
}
