#!/usr/bin/env bun
import { createInterface } from "node:readline/promises";
import type { Interface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import {
  createAgent,
  createCoreRuntime,
  startCoreRuntimeReload,
  type Agent,
  type AgentEvent,
} from "@morse/core";
import { listModels } from "@morse/adapters-codex";
import type { ThemeMode } from "@morse/ui";
import { repl } from "./repl";
import { render, setReasoningVisible } from "./render";
import { createRecorder, replayFile } from "./record";
import { createApprover } from "./approve";
import { startCliHotReload } from "./hot";
import { createAgentDeps, createReloadableAgent } from "./agents";
import { session, style } from "./session";
import { startTui, type StartTuiOptions } from "./tui/app";
import {
  defaultAuthFilePath,
  formatReport,
  reportExitCode,
  runDoctor,
} from "./doctor";

type Options = {
  model?: string;
  effort?: string;
  theme?: ThemeMode | "auto";
  showModels: boolean;
  doctor: boolean;
  yes: boolean;
  reasoning: boolean;
  watch: boolean;
  classic: boolean;
  record?: string;
  replay?: string;
  task: string;
};

function parseArgs(argv: readonly string[]): Options {
  const options: Options = {
    showModels: false,
    doctor: false,
    yes: false,
    reasoning: false,
    watch: false,
    classic: false,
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
    if (arg === "--models") {
      options.showModels = true;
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
    words.push(arg);
  }
  options.task = words.join(" ").trim();
  return options;
}

const options = parseArgs(process.argv.slice(2));
setReasoningVisible(options.reasoning);
// Keep the stable session hook pointed at the current renderer (also used by
// hot reload and the interactive REPL).
session.render = render;

if (options.replay) {
  const count = await replayFile(options.replay);
  process.stdout.write(`\nreplayed ${count} events from ${options.replay}\n`);
  process.exit(0);
}

if (options.showModels) {
  for (const model of await listModels()) {
    process.stdout.write(
      `${model.slug}  ${model.displayName}  ctx=${model.contextWindow}  efforts=${model.reasoningLevels.join(",")}\n`,
    );
  }
  process.exit(0);
}

if (options.doctor) {
  const report = await runDoctor({
    version: "0.0.0",
    authFile: defaultAuthFilePath(),
  });
  process.stdout.write(formatReport(report));
  process.exit(reportExitCode(report));
}

const emit = (event: AgentEvent): void => session.render(event);

const coreRuntime = createCoreRuntime();

const stops: Array<() => void> = [];
const notice = (what: string): void => {
  process.stdout.write(`${style.dim(`· reloaded ${what}`)}\n`);
};
if (options.watch) {
  stops.push(startCliHotReload(notice));
  process.on("exit", () => {
    for (const stop of stops) stop();
  });
}

function buildAgent(
  approve: (request: { command: string; cwd: string }) => Promise<boolean>,
): Agent {
  const reloadable = createReloadableAgent(() =>
    createAgent({
      model: options.model,
      reasoning: options.effort ? { effort: options.effort } : undefined,
      deps: createAgentDeps({ approve, cwd: process.cwd() }, coreRuntime),
    }),
  );
  if (options.watch) {
    stops.push(
      startCoreRuntimeReload(coreRuntime, (what) => {
        notice(what);
        reloadable.reload();
      }),
    );
  }
  return reloadable.agent;
}

const sessionState = { reader: null as Interface | null };

function ensureReader(): Interface {
  sessionState.reader ??= createInterface({ input: stdin, output: stdout });
  return sessionState.reader;
}

const recorder = options.record
  ? createRecorder(options.record, options.task === "")
  : null;

const canUseTui =
  !options.classic &&
  !options.task &&
  stdout.isTTY === true &&
  stdin.isTTY === true;

if (canUseTui) {
  const approvalBridge: {
    request?: (request: { command: string; cwd: string }) => Promise<boolean>;
  } = {};
  const approve = createApprover({
    yes: options.yes,
    allowedPatterns: new Set<string>(),
    ask: async () => "n",
  });
  const tuiApprove = async (request: { command: string; cwd: string }) => {
    if (options.yes) return true;
    return approvalBridge.request
      ? approvalBridge.request(request)
      : approve(request as any);
  };
  const agent = buildAgent(tuiApprove);
  await startTui({
    agent,
    model: options.model ?? "default",
    effort: options.effort,
    cwd: process.cwd(),
    watch: options.watch,
    recordPath: options.record,
    recorder,
    reasoning: options.reasoning,
    approvalBridge,
  } as any);
} else {
  const approve = createApprover({
    yes: options.yes,
    allowedPatterns: new Set<string>(),
    ask: (prompt) => ensureReader().question(prompt),
  });

  const agent = buildAgent(approve);

  if (options.task) {
    const onEvent = recorder
      ? (event: AgentEvent) => {
          emit(event);
          recorder(event);
        }
      : emit;
    try {
      const result = await agent.run(options.task, { onEvent });
      process.exitCode = result.stopReason === "end_turn" ? 0 : 1;
    } finally {
      sessionState.reader?.close();
    }
  } else {
    try {
      await repl(agent, ensureReader(), recorder);
    } finally {
      sessionState.reader?.close();
    }
  }
}
