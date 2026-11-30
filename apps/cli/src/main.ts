#!/usr/bin/env bun
import { createInterface } from "node:readline/promises";
import type { Interface } from "node:readline/promises";
import { readFile } from "node:fs/promises";
import { stdin, stdout } from "node:process";
import {
  assembleContext,
  createAgent,
  createCoreRuntime,
  startCoreRuntimeReload,
  type Agent,
  type AgentEvent,
  type ToolEntry,
} from "@morse/core";
import { listModels } from "@morse/adapters-codex";
import {
  createConnectManager,
  createDecisionTools,
  trackDecisionSession,
  withDecisionContext,
  type DecisionStore,
} from "@morse/connect";
import { parseArgs } from "./args";
import { loadCliSkills, selectCliSkills } from "./skills";
import { usageText } from "./usage";
import { versionText } from "./version";
import { repl } from "./repl";
import { render, setReasoningVisible } from "./render";
import { setTheme } from "./format";
import { createRecorder, replayFile } from "./record";
import { createApprover } from "./approve";
import { startCliHotReload } from "./hot";
import {
  createAgentDeps,
  createReloadableAgent,
  type ReloadableAgent,
} from "./agents";
import { loadComposerModels } from "./model-catalog";
import { composerModelSlug } from "./model-selection";
import { createFileSessionStore } from "@morse/adapters-local";
import { session } from "./session";
import { startTui, type StartTuiOptions } from "./tui/app";
import {
  defaultAuthFilePath,
  formatReport,
  reportExitCode,
  runDoctor,
} from "./doctor";

const options = parseArgs(process.argv.slice(2));
const cwd = options.cwd ?? process.cwd();
const enabledSkills = process.env["MORSE_SKILLS"]
  ?.split(",")
  .map((id) => id.trim())
  .filter((id) => id !== "");
const skills = selectCliSkills(await loadCliSkills(cwd), enabledSkills);
setReasoningVisible(options.reasoning);
if (options.theme) setTheme(options.theme);
// Keep the stable session hook pointed at the current renderer (also used by
// hot reload and the interactive REPL).
session.render = render;

if (options.showVersion) {
  process.stdout.write(`${versionText()}\n`);
  process.exit(0);
}

if (options.help) {
  process.stdout.write(`${usageText()}\n`);
  process.exit(0);
}

if (options.unknownFlags.length > 0) {
  process.stderr.write(
    `unknown flag: ${options.unknownFlags.join(", ")}\n${usageText()}\n`,
  );
  process.exit(2);
}

if (options.replay) {
  const count = await replayFile(options.replay);
  if (!options.quiet) {
    process.stdout.write(`\nreplayed ${count} events from ${options.replay}\n`);
  }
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

if (options.promptFile && !options.task) {
  options.task = (await readFile(options.promptFile, "utf8")).trim();
}

const emit = (event: AgentEvent): void => session.render(event);

const coreRuntime = createCoreRuntime();

if (options.listTools) {
  for (const tool of coreRuntime.tools) {
    process.stdout.write(`${tool.name}\n`);
  }
  process.exit(0);
}

const connect = createConnectManager();
const connectView = await connect.view();
process.on("exit", () => connect.close());

if (options.printModel) {
  process.stdout.write(`${selectedModel() ?? "default"}\n`);
  process.exit(0);
}

if (options.dryRun) {
  process.stdout.write(
    `${JSON.stringify(
      {
        model: selectedModel() ?? "default",
        effort: selectedEffort() ?? null,
        cwd,
        task: options.task,
        reasoning: options.reasoning,
        watch: options.watch,
        classic: options.classic,
        yes: options.yes,
        quiet: options.quiet,
        noAltScreen: options.noAltScreen,
        record: options.record ?? null,
        replay: options.replay ?? null,
        session: options.session ?? null,
        maxTurns: options.maxTurns ?? null,
        promptFile: options.promptFile ?? null,
      },
      null,
      2,
    )}\n`,
  );
  process.exit(0);
}

const stops: Array<() => void> = [];
if (options.watch) {
  // Watch mode reloads source in the background without adding status noise to the UI.
  stops.push(startCliHotReload(() => {}));
  process.on("exit", () => {
    for (const stop of stops) stop();
  });
}

function selectedModel(): string | undefined {
  const selection = connect.agentSelection();
  return composerModelSlug(
    selection,
    selection.backend === "connect"
      ? (connectView.activeModelRef ?? options.model)
      : options.model,
  );
}

function assembledDecisionContext(
  store: DecisionStore,
  cwd: string,
): string | undefined {
  const text = store.context({ scope: { kind: "repo", value: cwd } });
  if (text === "") return undefined;
  const assembled = assembleContext(
    [{ id: "decisions", source: "decision", text, priority: 10 }],
    512,
  );
  return assembled.text === "" ? undefined : assembled.text;
}

function selectedEffort(): string | undefined {
  const selection = connect.agentSelection();
  return options.effort ?? selection.effort ?? undefined;
}

function buildAgent(
  approve: (request: { command: string; cwd: string }) => Promise<boolean>,
): ReloadableAgent {
  const decisionStore = connect.decisionStore();
  const tools = (): readonly ToolEntry[] => [
    ...withDecisionContext(coreRuntime.tools, decisionStore),
    ...createDecisionTools(decisionStore, {
      sessionId: decisionSession.sessionId,
      checkpointId: decisionSession.checkpointId,
    }),
  ];
  const reloadable = createReloadableAgent(() =>
    createAgent({
      model: selectedModel(),
      reasoning: selectedEffort() ? { effort: selectedEffort() } : undefined,
      maxTurns: options.maxTurns,
      extraInstructions: assembledDecisionContext(decisionStore, cwd),
      skills,
      deps: createAgentDeps(
        {
          approve,
          cwd,
          remote: connect.remoteDeps() ?? undefined,
          sessionStore: decisionSession.sessionStore,
          tools: tools(),
        },
        coreRuntime,
      ),
    }),
  );
  if (options.watch) {
    stops.push(
      startCoreRuntimeReload(coreRuntime, () => {
        reloadable.reload();
      }),
    );
  }
  return reloadable;
}

const sessionState = { reader: null as Interface | null };

function ensureReader(): Interface {
  sessionState.reader ??= createInterface({ input: stdin, output: stdout });
  return sessionState.reader;
}

const recorder = options.record
  ? createRecorder(options.record, options.task === "")
  : null;
const sessionStore = options.session
  ? createFileSessionStore(options.session)
  : connect.sessionStore();
const decisionSession = trackDecisionSession(
  connect.decisionStore(),
  sessionStore,
);

const canUseTui =
  !options.classic &&
  !options.task &&
  stdout.isTTY === true &&
  stdin.isTTY === true;
const allowedPatterns = new Set<string>();

if (canUseTui) {
  try {
    const composerModels = await loadComposerModels(connect);
    const approvalBridge: {
      request?: (request: { command: string; cwd: string }) => Promise<boolean>;
    } = {};
    const approve = createApprover({
      yes: options.yes,
      allowedPatterns,
      ask: async () => "n",
    });
    const tuiApprove = async (request: { command: string; cwd: string }) => {
      if (options.yes) return true;
      return approvalBridge.request
        ? approvalBridge.request(request)
        : approve(request);
    };
    const reloadable = buildAgent(tuiApprove);
    await startTui({
      agent: reloadable.agent,
      model: selectedModel() ?? "default",
      effort: selectedEffort(),
      cwd,
      watch: options.watch,
      recordPath: options.record,
      recorder,
      reasoning: options.reasoning,
      approvalBridge,
      approvalPatterns: allowedPatterns,
      connect,
      models: composerModels,
      theme: options.theme,
      alternateScreen: !options.noAltScreen,
      onConnectChange: () => reloadable.reload(),
    });
  } finally {
    await recorder?.close();
    sessionState.reader?.close();
  }
} else {
  const approve = createApprover({
    yes: options.yes,
    allowedPatterns,
    ask: (prompt) => ensureReader().question(prompt),
  });

  const agent = buildAgent(approve).agent;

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
      await recorder?.close();
      sessionState.reader?.close();
    }
  } else {
    try {
      await repl(agent, ensureReader(), recorder);
    } finally {
      await recorder?.close();
      sessionState.reader?.close();
    }
  }
}
