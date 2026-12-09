import type { ThemeMode } from "@morse/ui/theme";

export type Options = {
  model?: string;
  effort?: string;
  theme?: ThemeMode | "auto";
  showModels: boolean;
  showVersion: boolean;
  help: boolean;
  doctor: boolean;
  yes: boolean;
  reasoning: boolean;
  watch: boolean;
  classic: boolean;
  noAltScreen: boolean;
  cwd?: string;
  maxTurns?: number;
  unknownFlags: string[];
  errors: string[];
  record?: string;
  replay?: string;
  session?: string;
  promptFile?: string;
  dryRun: boolean;
  outputFormat?: "plain" | "json";
  surface?: "cli" | "terminal" | "web" | "desktop";
  listTools: boolean;
  printModel: boolean;
  quiet: boolean;
  task: string;
};

function looksLikeFlag(value: string): boolean {
  return value.length > 1 && value.startsWith("-") && !/^-\d/.test(value);
}

export function parseArgs(argv: readonly string[]): Options {
  const options: Options = {
    showModels: false,
    showVersion: false,
    help: false,
    doctor: false,
    yes: false,
    reasoning: false,
    watch: false,
    classic: false,
    noAltScreen: false,
    cwd: undefined,
    maxTurns: undefined,
    unknownFlags: [],
    errors: [],
    record: undefined,
    replay: undefined,
    session: undefined,
    promptFile: undefined,
    dryRun: false,
    outputFormat: undefined,
    surface: undefined,
    listTools: false,
    printModel: false,
    quiet: false,
    task: "",
  };

  const setMaxTurns = (value: string): void => {
    const turns = Number(value);
    if (!Number.isSafeInteger(turns) || turns < 1) {
      options.errors.push("--max-turns expects a positive integer");
      return;
    }
    options.maxTurns = turns;
  };
  const setOutputFormat = (value: string): void => {
    if (value === "plain" || value === "json") {
      options.outputFormat = value;
    } else {
      options.errors.push("--output-format expects plain or json");
    }
  };
  const setSurface = (value: string): void => {
    if (
      value === "cli" ||
      value === "terminal" ||
      value === "web" ||
      value === "desktop"
    ) {
      options.surface = value;
    } else {
      options.errors.push("--surface expects cli, terminal, web, or desktop");
    }
  };
  const setTheme = (value: string): void => {
    if (value === "dark" || value === "light" || value === "auto") {
      options.theme = value;
    } else {
      options.errors.push("--theme expects dark, light, or auto");
    }
  };

  const valueFlags = new Map<string, (value: string) => void>([
    ["--model", (value) => (options.model = value)],
    ["--think", (value) => (options.effort = value)],
    ["--record", (value) => (options.record = value)],
    ["--replay", (value) => (options.replay = value)],
    ["--session", (value) => (options.session = value)],
    ["--prompt-file", (value) => (options.promptFile = value)],
    ["--cwd", (value) => (options.cwd = value)],
    ["--max-turns", setMaxTurns],
    ["--theme", setTheme],
    ["--output-format", setOutputFormat],
    ["--surface", setSurface],
  ]);
  const boolFlags = new Map<string, () => void>([
    ["--models", () => (options.showModels = true)],
    ["--version", () => (options.showVersion = true)],
    ["--help", () => (options.help = true)],
    ["--doctor", () => (options.doctor = true)],
    ["--yes", () => (options.yes = true)],
    ["--reasoning", () => (options.reasoning = true)],
    ["--watch", () => (options.watch = true)],
    ["--no-watch", () => (options.watch = false)],
    ["--classic", () => (options.classic = true)],
    ["--no-alt-screen", () => (options.noAltScreen = true)],
    ["--dry-run", () => (options.dryRun = true)],
    ["--list-tools", () => (options.listTools = true)],
    ["--print-model", () => (options.printModel = true)],
    ["--quiet", () => (options.quiet = true)],
  ]);
  const shortValueFlags = new Map<string, string>([
    ["m", "--model"],
    ["t", "--think"],
    ["o", "--record"],
    ["p", "--replay"],
    ["s", "--session"],
  ]);
  const shortBoolFlags = new Map<string, string>([
    ["v", "--version"],
    ["V", "--version"],
    ["h", "--help"],
    ["d", "--doctor"],
    ["y", "--yes"],
    ["a", "--yes"],
    ["r", "--reasoning"],
    ["w", "--watch"],
    ["c", "--classic"],
  ]);

  const words: string[] = [];

  const takeValue = (
    flag: string,
    attached: string | undefined,
    index: number,
  ): number => {
    if (attached !== undefined) {
      if (attached === "") {
        options.errors.push(`${flag} expects a value`);
      } else {
        valueFlags.get(flag)?.(attached);
      }
      return index;
    }
    const value = argv[index + 1];
    if (value === undefined || looksLikeFlag(value)) {
      options.errors.push(`${flag} expects a value`);
      return index;
    }
    valueFlags.get(flag)?.(value);
    return index + 1;
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) continue;
    if (arg === "--") {
      words.push(...argv.slice(index + 1));
      break;
    }
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      const flag = eq < 0 ? arg : arg.slice(0, eq);
      const attached = eq < 0 ? undefined : arg.slice(eq + 1);
      if (valueFlags.has(flag)) {
        index = takeValue(flag, attached, index);
        continue;
      }
      if (boolFlags.has(flag)) {
        if (attached !== undefined) {
          options.errors.push(`${flag} does not take a value`);
        } else {
          boolFlags.get(flag)?.();
        }
        continue;
      }
      options.unknownFlags.push(arg);
      continue;
    }
    if (arg.length > 1 && arg.startsWith("-") && arg !== "-") {
      const chars = arg.slice(1);
      for (let at = 0; at < chars.length; at += 1) {
        const short = chars[at];
        if (short === undefined) continue;
        const valueFlag = shortValueFlags.get(short);
        if (valueFlag !== undefined) {
          const rest = chars.slice(at + 1);
          const attached = rest === "" ? undefined : rest.replace(/^=/, "");
          index = takeValue(valueFlag, attached, index);
          break;
        }
        const boolFlag = shortBoolFlags.get(short);
        if (boolFlag !== undefined) {
          boolFlags.get(boolFlag)?.();
          continue;
        }
        options.unknownFlags.push(`-${short}`);
      }
      continue;
    }
    words.push(arg);
  }
  options.task = words.join(" ").trim();
  return options;
}
