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
  type ToolEntry,
} from "@morse/core";
import { listModels } from "@morse/adapters-codex";
import {
  createConnectManager,
  createDecisionTools,
  trackDecisionSession,
  withDecisionContext,
} from "@morse/connect";
import { parseArgs } from "./args";
import { usageText } from "./usage";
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
setReasoningVisible(options.reasoning);
if (options.theme) setTheme(options.theme);
// Keep the stable session hook pointed at the current renderer (also used by
// hot reload and the interactive REPL).
session.render = render;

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
const connect = createConnectManager();
const connectView = await connect.view();
process.on("exit", () => connect.close());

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
  if (selection.backend === "connect") {
    return selection.modelRef ?? connectView.activeModelRef ?? options.model;
  }
  return options.model;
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
      extraInstructions:
        decisionStore.context({
          scope: {
            kind: "repo",
            value: process.cwd(),
          },
        }) || undefined,
      deps: createAgentDeps(
        {
          approve,
          cwd: process.cwd(),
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
      cwd: process.cwd(),
      watch: options.watch,
      recordPath: options.record,
      recorder,
      reasoning: options.reasoning,
      approvalBridge,
      approvalPatterns: allowedPatterns,
      connect,
      models: connectView.models,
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
