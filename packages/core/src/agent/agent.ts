import { createKernel, type KernelState } from "../kernel";
import { skillInstructions } from "../skills";
import {
  completionStatus,
  emptyLedger,
  recordClaim,
  recordEvidence,
  recordMutation,
  type VerificationLedger,
} from "../verify/index.ts";
import {
  createContextTracker,
  digest,
  estimateTokens,
  planCompaction,
} from "../context/compaction";
import { MorseError } from "./errors";
import { validatePlan } from "./plan";
import { commandRunEntity, projectWorldModel } from "@morse/ontology";
import {
  createRunJournal,
  type ProviderDelta,
  type RunJournal,
} from "../events/index";
import { contextBudget, resolveModel } from "./model-selection";
import { assertNotAborted, requestWithRetry } from "./request";
import { stableStringify } from "./stable-json";
import { runToolIn, toolDefinitions, type ToolEntry } from "../tools/index";
import { createOutputStore } from "../tools/output-cap";
import type {
  Credential,
  CredentialSource,
  ProviderRouting,
} from "../ports/credentials";
import type { SessionCheckpointRef } from "../ports/session";
import type { ModelInfo, ToolSchema, TurnOutput } from "../ports/model";
import type { ShellKind } from "../ports/runner";
import {
  absolutePath,
  type AbsolutePath,
  type AgentConfig,
  type Deps,
  type HistoryItem,
  type RunOptions,
  type RunResult,
  type StopReason,
  type ToolCall,
  type ToolCallInfo,
  type ToolContext,
  type ToolResult,
  type Usage,
  type VerificationStatus,
} from "./types";

export type Agent = {
  run(prompt: string, options?: RunOptions): Promise<RunResult>;
  reset(): void;
  /** Continue an earlier conversation from a reconstructed history. */
  resume(items: readonly HistoryItem[]): void;
  /** Copy the current history so a replacement agent can resume the session. */
  snapshot(): readonly HistoryItem[];
  /** Persist the current history to the configured session store, if any. */
  checkpoint(): Promise<SessionCheckpointRef | null>;
  /** Restore history from the configured session store, if any. */
  restore(id?: string): Promise<boolean>;
  /** List saved checkpoints, newest first. */
  listCheckpoints(): Promise<readonly SessionCheckpointRef[]>;
  /** Current kernel phase for hosts that show run state. */
  kernelState?(): KernelState;
};

const DEFAULT_MAX_TURNS = 200;

/** A signature seen this many times in the recent window is refused. */
const MAX_REPEATED_CALLS = 3;
const REPEAT_WINDOW = MAX_REPEATED_CALLS * 2 + 1;

export function createAgent(config: AgentConfig): Agent {
  const deps: Deps = config.deps;
  const cwd: AbsolutePath = absolutePath(config.cwd ?? process.cwd());
  const shell: ShellKind = deps.shellKind;
  const maxTurns = config.maxTurns ?? DEFAULT_MAX_TURNS;
  if (
    config.maxTurns !== undefined &&
    (!Number.isSafeInteger(config.maxTurns) || config.maxTurns < 1)
  ) {
    throw new MorseError("provider", "maxTurns must be a positive integer");
  }
  if (config.maxCostUsd !== undefined && config.tokenCost === undefined) {
    throw new MorseError(
      "provider",
      "maxCostUsd needs token prices: pass tokenCost with inputUsdPerToken and outputUsdPerToken",
    );
  }
  for (const [name, value] of [
    ["maxTokens", config.maxTokens],
    ["maxCostUsd", config.maxCostUsd],
    ["maxRepeatedFailures", config.maxRepeatedFailures],
  ] as const) {
    if (value !== undefined && (!Number.isFinite(value) || value <= 0)) {
      throw new MorseError("provider", `${name} must be a positive number`);
    }
  }

  let schemas: readonly ToolSchema[] = [];
  let schemaTools: readonly ToolEntry[] | null = null;

  function currentSchemas(): readonly ToolSchema[] {
    if (schemaTools !== deps.tools) {
      schemaTools = deps.tools;
      schemas = toolDefinitions(deps.tools).map((tool) => ({
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      }));
    }
    return schemas;
  }

  let history: HistoryItem[] = [];
  let tokens: CredentialSource | null = null;
  let model: ModelInfo | null = null;
  let instructions = "";
  let projectionText = "";
  let cacheKey = crypto.randomUUID();
  const isRunning = (): boolean => {
    const phase = kernel.snapshot().phase;
    return phase === "running" || phase === "awaiting_tool";
  };
  let pendingSave: Promise<void> = Promise.resolve();
  const tracker = createContextTracker();
  const kernel = createKernel();
  // One store per agent: the expand tool can read any reference from an
  // earlier run in this process. A host may supply its own store.
  const outputStore = deps.outputStore ?? createOutputStore();

  async function ensureReady(): Promise<void> {
    const catalog = await deps.models.list();
    const chosen = resolveModel(catalog, config.model);
    const parts: string[] = [];
    if (config.extraInstructions) parts.push(config.extraInstructions);
    const skills = skillInstructions(config.skills ?? []);
    if (skills !== "") parts.push(skills);
    const addendum = parts.length === 0 ? "" : `\n\n${parts.join("\n\n")}`;
    tokens = deps.credentials;
    model = chosen;
    instructions = `${deps.instructions(shell)}${addendum}`;
  }

  function refreshProjection(goal: string): void {
    projectionText = "";
    if (config.ontologyMode === "off") return;
    const world = deps.worldModel;
    if (world === undefined || model === null) return;
    const budget = contextBudget(model);
    if (budget <= 0) return;
    const allowance = Math.max(128, Math.min(2048, Math.floor(budget * 0.05)));
    projectionText = projectWorldModel({
      worldModel: world,
      goal,
      budgetTokens: allowance,
    }).text;
  }

  async function saveCheckpoint(
    onError?: (error: string) => void,
  ): Promise<SessionCheckpointRef | null> {
    const store = deps.sessionStore;
    if (store === undefined) return null;
    const checkpoint = {
      version: 1 as const,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      history: structuredClone(history),
      cwd,
      model: config.model,
      effort: config.reasoning?.effort,
    };
    let ref: SessionCheckpointRef | null = null;
    pendingSave = pendingSave
      .then(async () => {
        ref = await store.save(checkpoint);
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        onError?.(message);
      });
    await pendingSave;
    return ref;
  }

  async function restoreCheckpoint(id?: string): Promise<boolean> {
    const store = deps.sessionStore;
    if (store === undefined) return false;
    const checkpoint = await store.load(id);
    if (checkpoint === null) return false;
    history = structuredClone([...checkpoint.history]);
    tracker.reset();
    cacheKey = crypto.randomUUID();
    return true;
  }

  async function requestOnce(
    credential: Credential,
    signal: AbortSignal,
    onDelta: (delta: ProviderDelta) => void,
  ): Promise<TurnOutput> {
    const current = model as ModelInfo; // typed-ok: model selection completed before the run loop
    return deps.model.streamTurn({
      history,
      model: { slug: current.slug },
      effort: config.reasoning?.effort ?? "high",
      summaries: config.reasoning?.summaries ?? false,
      tools: currentSchemas(),
      instructions:
        projectionText === ""
          ? instructions
          : `${instructions}\n\n${projectionText}`,
      cacheKey,
      bearer: credential.bearer,
      account: credential.account,
      ...routingOf(credential),
      signal,
      onDelta,
    });
  }

  function turn(signal: AbortSignal, journal: RunJournal): Promise<TurnOutput> {
    return requestWithRetry({
      source: tokens as CredentialSource, // typed-ok: token source selected before the run loop
      signal,
      attempt: () => journal.attempt(),
      request: (credential, onDelta) =>
        requestOnce(credential, signal, onDelta),
    });
  }

  function contextPercent(): number {
    const budget = contextBudget(model as ModelInfo); // typed-ok: model selection completed before the run loop
    if (budget <= 0) return 0;
    const used = Math.max(tracker.lastInputTokens(), estimateTokens(history));
    return Math.min(100, Math.round((used / budget) * 100));
  }

  /** The last thing the model said, so a stopped run still has an answer. */
  function lastAssistantText(): string {
    for (let index = history.length - 1; index >= 0; index -= 1) {
      const item = history[index];
      if (item === undefined) continue;
      if (
        !("kind" in item) &&
        item.role === "assistant" &&
        item.text.length > 0
      ) {
        return item.text;
      }
    }
    return "";
  }

  function dispatch(call: ToolCall, signal: AbortSignal): Promise<ToolResult> {
    if (!("args" in call)) {
      return Promise.resolve({
        ok: false,
        error: `invalid arguments: ${call.argsError}`,
      });
    }
    const context: ToolContext = {
      cwd,
      shell,
      signal,
      approve: (request) => deps.approval.approve(request),
      fs: deps.fs,
      runner: deps.shell,
      capabilities: deps.capabilities,
      sandbox: deps.sandbox,
      worldModel: deps.worldModel,
      pep: deps.pep,
      policyMode: deps.policyMode,
      outputStore,
      maxToolOutputChars: deps.maxToolOutputChars,
    };
    return runToolIn(deps.tools, call.name, call.args, context);
  }

  /**
   * Compresses dropped history into a handover note. Returns null when the
   * model cannot be reached, and the caller falls back to plain truncation.
   */
  async function summarize(
    items: readonly HistoryItem[],
    signal: AbortSignal,
    onUsage: (usage: Usage) => void,
  ): Promise<string | null> {
    if (items.length === 0) return null;
    const current = model as ModelInfo; // typed-ok: model selection completed before the run loop
    const silentJournal = createRunJournal(undefined);
    try {
      const output = await requestWithRetry({
        source: tokens as CredentialSource, // typed-ok: token source selected before the run loop
        signal,
        attempt: () => silentJournal.attempt(),
        onUsage,
        request: (credential, onDelta) =>
          deps.model.streamTurn({
            history: [
              {
                role: "user",
                text: `Compress this session transcript into a handover note.\n\n${digest(items)}`,
              },
            ],
            model: { slug: current.slug },
            effort: "low",
            summaries: false,
            tools: [],
            instructions:
              "You write handover notes for a coding agent that will continue this work. Keep file paths, commands, decisions, and results exact. Preserve the goal, acceptance criteria, the plan and its statuses, entities under modification with their read receipts, open claims, decisions with rationale, and user constraints. Drop everything else.",
            cacheKey,
            bearer: credential.bearer,
            account: credential.account,
            ...routingOf(credential),
            signal,
            onDelta,
          }),
      });
      const text = output.text.trim();
      return text.length > 0 ? text : null;
    } catch (cause) {
      if (cause instanceof MorseError && cause.kind === "cancelled")
        throw cause;
      return null;
    }
  }

  return {
    async run(prompt: string, options: RunOptions = {}): Promise<RunResult> {
      if (prompt.trim() === "") {
        throw new MorseError("provider", "prompt must not be empty");
      }
      if (isRunning()) throw new Error("agent is already running");
      kernel.transition({ kind: "start" });
      const signal = options.signal ?? new AbortController().signal;
      const journal = createRunJournal(options.onEvent);
      const usage: Usage = { inputTokens: 0, outputTokens: 0 };
      const acceptance = options.acceptance ?? [];
      const evidenceByClaim = new Map<string, string[]>();
      let ledger = emptyLedger();
      let evidenceCount = 0;
      const resolvedLedger = (): VerificationLedger => {
        let current = ledger;
        for (const criterion of acceptance) {
          current = recordClaim(current, {
            id: criterion.id,
            type: criterion.type,
            subject: criterion.subject,
            evidenceIds: evidenceByClaim.get(criterion.id) ?? [],
            provenance: { source: "model", trust: "model-generated" },
          });
        }
        return current;
      };
      const verification = (): VerificationStatus =>
        completionStatus(resolvedLedger());
      const withVerification = (result: RunResult): RunResult =>
        acceptance.length === 0
          ? result
          : {
              ...result,
              verification: verification(),
              verificationLedger: resolvedLedger(),
            };
      try {
        assertNotAborted(signal);
        if (options.plan !== undefined) {
          const validation = validatePlan(
            options.plan,
            deps.tools.map((tool) => tool.name),
          );
          if (!validation.ok) {
            const rejection = validation.rejection;
            throw new MorseError(
              "provider",
              `plan rejected before execution: step ${rejection.stepIndex + 1} (${rejection.tool}): ${rejection.reason}`,
              undefined,
              { code: "PLAN_REJECTED" },
            );
          }
        }
        if (!tokens || !model) await ensureReady();
        assertNotAborted(signal);
        await pendingSave;
        assertNotAborted(signal);
        if (history.length === 0) await restoreCheckpoint();
        assertNotAborted(signal);
        history.push({ role: "user", text: prompt });
        journal.userMessage(prompt);
        journal.runStart();
        const now = config.now ?? Date.now;
        const startedAt = now();
        let modelMs = 0;
        const recentCalls: string[] = [];
        let consecutiveFailures = 0;
        let costUsd = 0;
        const costOf = (part: Usage): number =>
          config.tokenCost === undefined
            ? 0
            : part.inputTokens * config.tokenCost.inputUsdPerToken +
              part.outputTokens * config.tokenCost.outputUsdPerToken;
        const finishRun = async (
          stopReason: StopReason,
          text: string,
        ): Promise<RunResult> => {
          const durationMs = now() - startedAt;
          journal.runComplete({
            stopReason,
            usage,
            durationMs,
            latency: { modelMs, frameworkMs: durationMs - modelMs },
            model: (model as ModelInfo).slug, // typed-ok: model selection completed before the run loop
            contextPercent: contextPercent(),
            ...(config.tokenCost === undefined ? {} : { costUsd }),
          });
          return withVerification({
            text,
            stopReason,
            usage,
            ...(config.tokenCost === undefined ? {} : { costUsd }),
          });
        };
        const finishContextLimit = async (): Promise<RunResult> =>
          finishRun("context_limit", lastAssistantText());

        for (let turnIndex = 0; turnIndex < maxTurns; turnIndex += 1) {
          const budget = contextBudget(model as ModelInfo); // typed-ok: model selection completed before the run loop
          const size = Math.max(
            tracker.lastInputTokens(),
            estimateTokens(history),
          );
          if (size > budget) {
            const plan = planCompaction(history, budget);
            if (!plan || estimateTokens(plan.keep) > budget) {
              return await finishContextLimit();
            }
            const summaryStartedAt = now();
            const summaryUsage: Usage = { inputTokens: 0, outputTokens: 0 };
            const summary = await summarize(plan.drop, signal, (part) => {
              usage.inputTokens += part.inputTokens;
              usage.outputTokens += part.outputTokens;
              summaryUsage.inputTokens += part.inputTokens;
              summaryUsage.outputTokens += part.outputTokens;
              costUsd += costOf(part);
            });
            modelMs += now() - summaryStartedAt;
            if (summaryUsage.inputTokens + summaryUsage.outputTokens > 0) {
              journal.usage(summaryUsage, "compaction");
            }
            assertNotAborted(signal);
            history = summary
              ? [{ role: "summary", text: summary }, ...plan.keep]
              : plan.keep;
            journal.compaction(plan.drop.length);
          }

          refreshProjection(prompt);
          const turnStartedAt = now();
          const output = await turn(signal, journal);
          modelMs += now() - turnStartedAt;
          assertNotAborted(signal);
          usage.inputTokens += output.usage.inputTokens;
          usage.outputTokens += output.usage.outputTokens;
          costUsd += costOf(output.usage);
          tracker.record(output.usage);
          journal.usage(output.usage, "turn");
          if (
            config.maxTokens !== undefined &&
            usage.inputTokens + usage.outputTokens > config.maxTokens
          ) {
            return await finishRun(
              "token_limit",
              output.text.length > 0 ? output.text : lastAssistantText(),
            );
          }
          if (config.maxCostUsd !== undefined && costUsd > config.maxCostUsd) {
            return await finishRun(
              "cost_limit",
              output.text.length > 0 ? output.text : lastAssistantText(),
            );
          }

          if (output.text.length > 0 || output.continuation.length > 0) {
            history.push({
              role: "assistant",
              text: output.text,
              continuation:
                output.continuation.length > 0
                  ? output.continuation
                  : undefined,
            });
          }

          if (output.calls.length === 0) {
            return await finishRun("end_turn", output.text);
          }

          for (const call of output.calls) {
            assertNotAborted(signal);
            const signature = callSignature(call);
            recentCalls.push(signature);
            if (recentCalls.length > REPEAT_WINDOW) recentCalls.shift();
            const repeated = recentCalls.filter(
              (item) => item === signature,
            ).length;
            const info = preview(call);
            journal.toolCall(info);
            kernel.transition({ kind: "tool_call" });
            const result: ToolResult =
              repeated > MAX_REPEATED_CALLS
                ? {
                    ok: false,
                    error: `the same tool call was requested ${repeated} times in the last ${REPEAT_WINDOW} calls; you are likely stuck in a loop. Change approach or ask the user what to do next.`,
                  }
                : await dispatch(call, signal);
            journal.toolResult(info, result);
            consecutiveFailures = result.ok ? 0 : consecutiveFailures + 1;
            if (call.name === "bash" && deps.worldModel !== undefined) {
              const command =
                "args" in call &&
                typeof call.args === "object" &&
                call.args !== null &&
                "command" in call.args &&
                typeof call.args["command"] === "string"
                  ? call.args["command"]
                  : "";
              deps.worldModel.addEntity(
                commandRunEntity({
                  key: `${call.id || crypto.randomUUID()}`,
                  command,
                  exitCode: result.ok ? 0 : 1,
                }),
              );
            }
            if (acceptance.length > 0) {
              for (const criterion of acceptance) {
                if (criterion.tool !== call.name) continue;
                const id = `${criterion.id}-${evidenceCount++}`;
                ledger = recordEvidence(ledger, {
                  id,
                  kind: call.name === "bash" ? "command" : "observation",
                  subject: criterion.subject,
                  summary: `tool ${call.name}`,
                  at: Date.now(),
                  exitCode: result.ok ? 0 : 1,
                  provenance: { source: call.name, trust: "tool-data" },
                });
                evidenceByClaim.set(criterion.id, [
                  ...(evidenceByClaim.get(criterion.id) ?? []),
                  id,
                ]);
              }
              if (
                result.ok &&
                (call.name === "edit" || call.name === "write")
              ) {
                for (const criterion of acceptance) {
                  ledger = recordMutation(
                    ledger,
                    criterion.subject,
                    Date.now(),
                  );
                }
              }
            }
            kernel.transition({ kind: "tool_result" });
            history.push({ kind: "tool_round", call, result });
            assertNotAborted(signal);
            if (
              config.maxRepeatedFailures !== undefined &&
              consecutiveFailures > config.maxRepeatedFailures
            ) {
              return await finishRun("failure_limit", lastAssistantText());
            }
          }
        }

        return await finishRun("turn_limit", lastAssistantText());
      } finally {
        kernel.transition({ kind: signal.aborted ? "cancel" : "finish" });
        if (signal.aborted || history.length > 0) {
          await saveCheckpoint((error) => journal.checkpointFailed(error));
        }
      }
    },
    reset() {
      if (isRunning())
        throw new Error("cannot reset while the agent is running");
      history = [];
      tracker.reset();
      cacheKey = crypto.randomUUID();
      void saveCheckpoint();
    },
    resume(items: readonly HistoryItem[]) {
      if (isRunning())
        throw new Error("cannot resume while the agent is running");
      history = structuredClone([...items]);
      tracker.reset();
      cacheKey = crypto.randomUUID();
      void saveCheckpoint();
    },
    snapshot() {
      return structuredClone(history);
    },
    async checkpoint() {
      return saveCheckpoint();
    },
    async restore(id?: string) {
      if (isRunning())
        throw new Error("cannot restore while the agent is running");
      return restoreCheckpoint(id);
    },
    async listCheckpoints() {
      const store = deps.sessionStore;
      if (store?.list === undefined) return [];
      return store.list();
    },
    kernelState: () => kernel.snapshot(),
  };
}

function routingOf(credential: Credential): ProviderRouting {
  return credential.keyId === undefined
    ? {}
    : { providerId: credential.providerId, keyId: credential.keyId };
}

function preview(call: ToolCall): ToolCallInfo {
  return {
    name: call.name,
    args: "args" in call ? call.args : { error: call.argsError },
  };
}

/** A stable identity for a call, so repeated requests compare equal. */
function callSignature(call: ToolCall): string {
  if (!("args" in call)) return `${call.name}\u0000${call.argsError}`;
  return `${call.name}\u0000${stableStringify(call.args)}`;
}

export { stableStringify };
