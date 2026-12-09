#!/usr/bin/env bun
import { createInterface } from "node:readline/promises";
import type { Interface } from "node:readline/promises";
import { readFile } from "node:fs/promises";
import { stdin, stdout } from "node:process";
import {
  assembleContext,
  createAgent,
  createCoreRuntime,
  createOutputStore,
  negotiate,
  createWorldModel,
  startCoreRuntimeReload,
  type AgentEvent,
  type SessionProfile,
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
import { repl } from "./classic/repl";
import { render, setReasoningVisible } from "./classic/render";
import { setTheme } from "./classic/format";
import { createRecorder, replayFile, type Recorder } from "./classic/record";
import { createHeadlessEmitter } from "./headless";
import { launchDecision } from "./launch";
import { createApprover } from "./approve";
import { startCliHotReload } from "./hot";
import {
  createAgentDeps,
  createReloadableAgent,
  type ReloadableAgent,
} from "./agents";
import { loadComposerModels } from "./models/model-catalog";
import { composerModelSlug } from "./models/model-selection";
import { createFileSessionStore } from "@morse/adapters-local";
import { session } from "./classic/session";
import { startTui } from "./tui/app";
import {
  defaultAuthFilePath,
  formatReport,
  reportExitCode,
  runDoctor,
} from "./doctor";

const options = parseArgs(process.argv.slice(2));
const cwd = options.cwd ?? process.cwd();
setReasoningVisible(options.reasoning);
if (options.theme) setTheme(options.theme);
// Keep the stable session hook pointed at the current renderer (also used by
// hot reload and the interactive REPL).
session.render = render;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

if (options.errors.length > 0 || options.unknownFlags.length > 0) {
  for (const error of options.errors) {
    process.stderr.write(`${error}\n`);
  }
  if (options.unknownFlags.length > 0) {
    process.stderr.write(`unknown flag: ${options.unknownFlags.join(", ")}\n`);
  }
  process.stderr.write(`${usageText()}\n`);
  process.exit(2);
}

if (options.showVersion) {
  process.stdout.write(`${versionText()}\n`);
  process.exit(0);
}

if (options.help) {
  process.stdout.write(`${usageText()}\n`);
  process.exit(0);
}

if (options.replay) {
  try {
    const count = await replayFile(options.replay);
    if (!options.quiet) {
      process.stdout.write(
        `\nreplayed ${count} events from ${options.replay}\n`,
      );
    }
  } catch (error) {
    process.stderr.write(`error: ${errorMessage(error)}\n`);
    process.exit(1);
  }
  process.exit(0);
}

if (options.showModels) {
  try {
    for (const model of await listModels()) {
      process.stdout.write(
        `${model.slug}  ${model.displayName}  ctx=${model.contextWindow}  efforts=${model.reasoningLevels.join(",")}\n`,
      );
    }
  } catch (error) {
    process.stderr.write(`error: ${errorMessage(error)}\n`);
    process.exit(1);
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

if (options.surface && !options.task) {
  if (options.surface === "web" || options.surface === "desktop") {
    process.stderr.write(
      `surface "${options.surface}" is not implemented yet\n`,
    );
    process.exit(1);
  }
  let buffer = "";
  for await (const chunk of stdin) {
    buffer += String(chunk);
    if (buffer.includes("\n")) break;
  }
  const line =
    buffer
      .split("\n")
      .find((part) => part.trim() !== "")
      ?.trim() ?? "";
  const reply = (
    id: string | number | null,
    body:
      | { result: unknown }
      | { error: { code: number; message: string; data?: unknown } },
  ): void => {
    process.stdout.write(
      `${JSON.stringify({ jsonrpc: "2.0", id, ...body })}\n`,
    );
  };
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    reply(null, {
      error: {
        code: -32700,
        message: "Parse error",
        data: { kind: "parse_error" },
      },
    });
    process.exit(1);
  }
  const record =
    typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>) // typed-ok: the typeof guard above narrows parsed to an object
      : null;
  const rawId = record?.["id"];
  const id =
    typeof rawId === "string" || typeof rawId === "number" || rawId === null
      ? rawId
      : null;
  if (record?.["method"] !== "rpc.handshake") {
    reply(id, { error: { code: -32601, message: "Method not found" } });
    process.exit(1);
  }
  // negotiate validates every profile field at runtime.
  const profile = record["params"] as SessionProfile; // typed-ok: negotiate refuses a bad or non-object profile
  const result = negotiate(profile);
  if (result.accepted) {
    reply(id, { result });
    process.exit(0);
  }
  reply(id, {
    error: {
      code: result.code,
      message: result.message,
      data: { kind: "handshake_rejected", accepted: false },
    },
  });
  process.exit(1);
}

if (options.promptFile && !options.task) {
  try {
    options.task = (await readFile(options.promptFile, "utf8")).trim();
  } catch (error) {
    process.stderr.write(
      `cannot read prompt file ${options.promptFile}: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exit(2);
  }
  if (options.task === "") {
    process.stderr.write(`prompt file ${options.promptFile} is empty\n`);
    process.exit(2);
  }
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
let connectView: Awaited<ReturnType<typeof connect.view>>;
try {
  connectView = await connect.view();
} catch (error) {
  process.stderr.write(`error: ${errorMessage(error)}\n`);
  process.exit(1);
}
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
        outputFormat: options.outputFormat ?? null,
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

// Skills load here, after every early-exit flag above, so --help, --version,
// and the other print-and-exit paths never touch the skills directory.
const enabledSkills = process.env["MORSE_SKILLS"]
  ?.split(",")
  .map((id) => id.trim())
  .filter((id) => id !== "");
const skills = selectCliSkills(await loadCliSkills(cwd), enabledSkills);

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
  const worldModel = createWorldModel();
  const outputStore = createOutputStore();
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
          outputStore,
          tools: tools(),
          worldModel,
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

const sessionState: { reader: Interface | null } = { reader: null };

function ensureReader(): Interface {
  sessionState.reader ??= createInterface({ input: stdin, output: stdout });
  return sessionState.reader;
}

let recorder: Recorder | null = null;
if (options.record) {
  try {
    recorder = createRecorder(options.record, options.task === "");
  } catch (error) {
    process.stderr.write(
      `cannot open recording file ${options.record}: ${errorMessage(error)}\n`,
    );
    process.exit(2);
  }
}

async function closeRecorder(): Promise<void> {
  if (recorder === null) return;
  try {
    await recorder.close();
  } catch (error) {
    process.stderr.write(
      `error: cannot write recording: ${errorMessage(error)}\n`,
    );
    process.exitCode = 1;
  }
}
const sessionStore = options.session
  ? createFileSessionStore(options.session)
  : connect.sessionStore();
const decisionSession = trackDecisionSession(
  connect.decisionStore(),
  sessionStore,
);

const launch = launchDecision(options, {
  stdin: Boolean(stdin.isTTY),
  stdout: Boolean(stdout.isTTY),
});
const allowedPatterns = new Set<string>();

if (launch.useTui) {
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
      initialPrompt: launch.initialPrompt,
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
    await closeRecorder();
    sessionState.reader?.close();
  }
} else {
  const approve = createApprover({
    yes: options.yes,
    allowedPatterns,
    interactive: Boolean(stdin.isTTY),
    ask: (prompt) => ensureReader().question(prompt),
  });

  const agent = buildAgent(approve).agent;

  if (options.task) {
    const headless = options.outputFormat
      ? createHeadlessEmitter(options.outputFormat, {
          stdout: (text) => {
            process.stdout.write(text);
          },
          stderr: (text) => {
            process.stderr.write(text);
          },
        })
      : null;
    const onEvent = (event: AgentEvent): void => {
      if (headless) headless.handle(event);
      else emit(event);
      recorder?.(event);
    };
    const controller = new AbortController();
    let interruption: number | undefined;
    const onSigint = (): void => {
      interruption = 130;
      controller.abort();
    };
    const onSigterm = (): void => {
      interruption = 143;
      controller.abort();
    };
    process.on("SIGINT", onSigint);
    process.on("SIGTERM", onSigterm);
    try {
      const result = await agent.run(options.task, {
        onEvent,
        signal: controller.signal,
      });
      headless?.finish(result.stopReason, result.verification);
      process.exitCode =
        interruption ?? (result.stopReason === "end_turn" ? 0 : 1);
    } catch (error) {
      if (interruption !== undefined) {
        process.exitCode = interruption;
      } else if (headless) {
        headless.fail(errorMessage(error));
        process.exitCode = 1;
      } else {
        process.stderr.write(`error: ${errorMessage(error)}\n`);
        process.exitCode = 1;
      }
    } finally {
      process.off("SIGINT", onSigint);
      process.off("SIGTERM", onSigterm);
      await closeRecorder();
      sessionState.reader?.close();
    }
  } else {
    try {
      await repl(agent, ensureReader(), recorder);
    } finally {
      await closeRecorder();
      sessionState.reader?.close();
    }
  }
}
