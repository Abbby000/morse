import type { ThemeMode } from "@morse/ui";

export type Options = {
  model?: string;
  effort?: string;
  theme?: ThemeMode | "auto";
  showModels: boolean;
  help: boolean;
  doctor: boolean;
  yes: boolean;
  reasoning: boolean;
  watch: boolean;
  classic: boolean;
  noAltScreen: boolean;
  unknownFlags: string[];
  record?: string;
  replay?: string;
  session?: string;
  task: string;
};

export function parseArgs(argv: readonly string[]): Options {
  const options: Options = {
    showModels: false,
    help: false,
    doctor: false,
    yes: false,
    reasoning: false,
    watch: false,
    classic: false,
    noAltScreen: false,
    unknownFlags: [],
    record: undefined,
    replay: undefined,
    session: undefined,
    task: "",
  };
  const words: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) continue;
    if (arg === "--model") {
      const value = argv[index + 1];
      if (value !== undefined) options.model = value;
      index += 1;
      continue;
    }
    if (arg === "--think") {
      const value = argv[index + 1];
      if (value !== undefined) options.effort = value;
      index += 1;
      continue;
    }
    if (arg === "--record") {
      const value = argv[index + 1];
      if (value !== undefined) options.record = value;
      index += 1;
      continue;
    }
    if (arg === "--replay") {
      const value = argv[index + 1];
      if (value !== undefined) options.replay = value;
      index += 1;
      continue;
    }
    if (arg === "--session") {
      const value = argv[index + 1];
      if (value !== undefined) options.session = value;
      index += 1;
      continue;
    }
    if (arg === "--models") {
      options.showModels = true;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      options.help = true;
      continue;
    }
    if (arg === "--doctor") {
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
    if (arg === "--yes" || arg === "-y") {
      options.yes = true;
      continue;
    }
    if (arg === "--reasoning") {
      options.reasoning = true;
      continue;
    }
    if (arg === "--watch" || arg === "-w") {
      options.watch = true;
      continue;
    }
    if (arg === "--classic") {
      options.classic = true;
      continue;
    }
    if (arg === "--no-alt-screen") {
      options.noAltScreen = true;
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
