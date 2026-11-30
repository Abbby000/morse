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
  record?: string;
  replay?: string;
  session?: string;
  promptFile?: string;
  dryRun: boolean;
  listTools: boolean;
  printModel: boolean;
  quiet: boolean;
  task: string;
};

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
    record: undefined,
    replay: undefined,
    session: undefined,
    promptFile: undefined,
    dryRun: false,
    listTools: false,
    printModel: false,
    quiet: false,
    task: "",
  };
  const words: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) continue;
    if (arg === "--model" || arg === "-m") {
      const value = argv[index + 1];
      if (value !== undefined) options.model = value;
      index += 1;
      continue;
    }
    if (arg === "--think" || arg === "-t") {
      const value = argv[index + 1];
      if (value !== undefined) options.effort = value;
      index += 1;
      continue;
    }
    if (arg === "--record" || arg === "-o") {
      const value = argv[index + 1];
      if (value !== undefined) options.record = value;
      index += 1;
      continue;
    }
    if (arg === "--replay" || arg === "-p") {
      const value = argv[index + 1];
      if (value !== undefined) options.replay = value;
      index += 1;
      continue;
    }
    if (arg === "--session" || arg === "-s") {
      const value = argv[index + 1];
      if (value !== undefined) options.session = value;
      index += 1;
      continue;
    }
    if (arg === "--prompt-file") {
      const value = argv[index + 1];
      if (value !== undefined) options.promptFile = value;
      index += 1;
      continue;
    }
    if (arg === "--cwd") {
      const value = argv[index + 1];
      if (value !== undefined) options.cwd = value;
      index += 1;
      continue;
    }
    if (arg === "--max-turns") {
      const value = argv[index + 1];
      const turns = value === undefined ? Number.NaN : Number(value);
      if (!Number.isSafeInteger(turns) || turns < 1) {
        process.stderr.write("--max-turns expects a positive integer\n");
        process.exit(2);
      }
      options.maxTurns = turns;
      index += 1;
      continue;
    }
    if (arg === "--models") {
      options.showModels = true;
      continue;
    }
    if (arg === "--version" || arg === "-v") {
      options.showVersion = true;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      options.help = true;
      continue;
    }
    if (arg === "--doctor" || arg === "-d") {
      options.doctor = true;
      continue;
    }
    if (arg === "--theme") {
      const value = argv[index + 1];
      if (value === "dark" || value === "light" || value === "auto") {
        options.theme = value;
      } else {
        process.stderr.write("--theme expects dark, light, or auto\n");
        process.exit(2);
      }
      index += 1;
      continue;
    }
    if (arg === "--yes" || arg === "-y" || arg === "-a") {
      options.yes = true;
      continue;
    }
    if (arg === "--reasoning" || arg === "-r") {
      options.reasoning = true;
      continue;
    }
    if (arg === "--watch" || arg === "-w") {
      options.watch = true;
      continue;
    }
    if (arg === "--no-watch") {
      options.watch = false;
      continue;
    }
    if (arg === "--classic" || arg === "-c") {
      options.classic = true;
      continue;
    }
    if (arg === "--no-alt-screen") {
      options.noAltScreen = true;
      continue;
    }
    if (arg === "--dry-run") {
      options.dryRun = true;
      continue;
    }
    if (arg === "--list-tools") {
      options.listTools = true;
      continue;
    }
    if (arg === "--print-model") {
      options.printModel = true;
      continue;
    }
    if (arg === "--quiet") {
      options.quiet = true;
      continue;
    }
    if (arg === "--") {
      words.push(...argv.slice(index + 1));
      break;
    }
    if (arg.startsWith("--")) {
      options.unknownFlags.push(arg);
      continue;
    }
    words.push(arg);
  }
  options.task = words.join(" ").trim();
  return options;
}
