import {
  createContextTracker,
  digest,
  estimateTokens,
  planCompaction,
} from "./context";
import { MorseError } from "./errors";
import { hot } from "./hot";
import { contextBudget, resolveModel } from "./model-selection";
import { runToolIn, toolDefinitions } from "./tools/index";
import type { CredentialSource } from "../ports/credentials";
import type {
  ModelCatalog,
  ModelInfo,
  ModelProvider,
  ToolSchema,
  TurnOutput,
} from "../ports/model";
import type { ShellKind } from "../ports/runner";
import {
  absolutePath,
  type AbsolutePath,
  type AccountId,
  type AgentConfig,
  type AgentEvent,
  type Deps,
  type HistoryItem,
  type RunOptions,
  type RunResult,
  type Tool,
  type ToolCall,
  type ToolCallInfo,
  type ToolContext,
  type ToolResult,
  type Usage,
} from "./types";

export type Agent = {
  run(prompt: string, options?: RunOptions): Promise<RunResult>;
  reset(): void;
  /** Continue an earlier conversation from a reconstructed history. */
  resume(items: readonly HistoryItem[]): void;
};

const DEFAULT_MAX_TURNS = 200;

/** Identical tool calls this many times in a row are tolerated; the next is refused. */
const MAX_REPEATED_CALLS = 3;

const TRANSIENT_RETRIES = 3;
const TRANSIENT_RETRY_DELAYS_MS: readonly number[] = [500, 1_000, 2_000];

export function createAgent(config: AgentConfig = {}): Agent {
  const cwd: AbsolutePath = absolutePath(config.cwd ?? process.cwd());
  const shell: ShellKind = config.shell ?? hot.shellKind;
  const maxTurns = config.maxTurns ?? DEFAULT_MAX_TURNS;

  // The composition root installs adapters through configureAdapters. A
  // direct deps argument overrides them for one agent.
  const credentials =
    config.deps?.credentials ??
    hot.createCredentials(
      config.authFile ? absolutePath(config.authFile) : hot.defaultAuthFile(),
    );
  const deps: Deps = {
    model: config.deps?.model ?? defaultModelProvider(),
    credentials,
    models:
      config.deps?.models ?? defaultModelCatalog(credentials, config.baseUrl),
    fs: config.deps?.fs ?? hot.fs,
    shell: config.deps?.shell ?? hot.shell,
    approval: config.deps?.approval ?? {
      approve: config.approve ?? (async () => false),
    },
  };

  let schemas: readonly ToolSchema[] = [];
  let toolsVersion = -1;

  function currentSchemas(): readonly ToolSchema[] {
    if (toolsVersion !== hot.toolsVersion) {
      toolsVersion = hot.toolsVersion;
      schemas = toolDefinitions(hot.tools).map((tool) => ({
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
  let cacheKey = crypto.randomUUID();
  let running = false;
  const tracker = createContextTracker();

  async function ensureReady(): Promise<void> {
    const catalog = await deps.models.list();
    const chosen = resolveModel(catalog, config.model);
    const addendum = config.extraInstructions
      ? `\n\n${config.extraInstructions}`
      : "";
    tokens = deps.credentials;
    model = chosen;
    instructions = `${hot.instructions(shell)}${addendum}`;
  }

  async function requestOnce(
    bearer: string,
    account: AccountId,
    signal: AbortSignal,
    onEvent: ((event: AgentEvent) => void) | undefined,
  ): Promise<TurnOutput> {
    const current = model as ModelInfo;
    return deps.model.streamTurn({
      history,
      model: { slug: current.slug },
      effort: config.reasoning?.effort ?? "high",
      summaries: config.reasoning?.summaries ?? false,
      tools: currentSchemas(),
      instructions,
      cacheKey,
      bearer,
      account,
      signal,
      baseUrl: config.baseUrl,
      onDelta: (delta) => {
        if (delta.kind === "text")
          onEvent?.({ type: "assistant_text_delta", text: delta.text });
        else onEvent?.({ type: "reasoning_delta", text: delta.text });
      },
    });
  }

  async function turn(
    signal: AbortSignal,
    onEvent: ((event: AgentEvent) => void) | undefined,
  ): Promise<TurnOutput> {
    const source = tokens as CredentialSource;
    let attempt = 0;
    for (;;) {
      try {
        const { bearer, account } = await source.access();
        return await requestOnce(bearer, account, signal, onEvent);
      } catch (error) {
        if (error instanceof MorseError && error.kind === "auth") {
          await source.invalidate();
          const retry = await source.access();
          return await requestOnce(
            retry.bearer,
            retry.account,
            signal,
            onEvent,
          );
        }
        if (
          error instanceof MorseError &&
          isTransient(error) &&
          attempt < TRANSIENT_RETRIES
        ) {
          attempt += 1;
          await sleep(TRANSIENT_RETRY_DELAYS_MS[attempt - 1] ?? 0, signal);
          continue;
        }
        throw error;
      }
    }
  }

  function contextPercent(): number {
    const budget = contextBudget(model as ModelInfo);
    if (budget <= 0) return 0;
    const used = Math.max(tracker.lastInputTokens(), estimateTokens(history));
    return Math.min(100, Math.round((used / budget) * 100));
  }

  /** The last thing the model said, so a stopped run still has an answer. */
  function lastAssistantText(): string {
    for (let index = history.length - 1; index >= 0; index -= 1) {
      const item = history[index]!;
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
    };
    return runToolIn(hot.tools, call.name, call.args, context);
  }

  /**
   * Compresses dropped history into a handover note. Returns null when the
   * model cannot be reached, and the caller falls back to plain truncation.
   */
  async function summarize(
    items: readonly HistoryItem[],
    signal: AbortSignal,
  ): Promise<string | null> {
    if (items.length === 0) return null;
    const source = tokens as CredentialSource;
    const current = model as ModelInfo;
    try {
      const { bearer, account } = await source.access();
      const output = await deps.model.streamTurn({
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
          "You write handover notes for a coding agent that will continue this work. Keep file paths, commands, decisions, and results exact. Drop everything else.",
        cacheKey,
        bearer,
        account,
        signal,
        onDelta: () => {},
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
      if (running) throw new Error("agent is already running");
      running = true;
      const signal = options.signal ?? new AbortController().signal;
      const onEvent = options.onEvent;
      const usage: Usage = { inputTokens: 0, outputTokens: 0 };
      try {
        if (signal.aborted) {
          throw new MorseError("cancelled", "run aborted");
        }
        if (!tokens || !model) await ensureReady();
        history.push({ role: "user", text: prompt });
        onEvent?.({ type: "user_message", text: prompt });
        onEvent?.({ type: "run_start" });
        const startedAt = Date.now();
        let lastSignature: string | null = null;
        let repeated = 0;

        for (let turnIndex = 0; turnIndex < maxTurns; turnIndex += 1) {
          const budget = contextBudget(model as ModelInfo);
          const size = Math.max(
            tracker.lastInputTokens(),
            estimateTokens(history),
          );
          if (size > budget) {
            const plan = planCompaction(history, budget);
            if (!plan) {
              onEvent?.({
                type: "run_complete",
                stopReason: "context_limit",
                usage,
                durationMs: Date.now() - startedAt,
                model: (model as ModelInfo).slug,
                contextPercent: contextPercent(),
              });
              return {
                text: lastAssistantText(),
                stopReason: "context_limit",
                usage,
              };
            }
            const summary = await summarize(plan.drop, signal);
            history = summary
              ? [{ role: "summary", text: summary }, ...plan.keep]
              : plan.keep;
            onEvent?.({ type: "compaction", removed: plan.drop.length });
          }

          const output = await turn(signal, onEvent);
          if (signal.aborted) {
            throw new MorseError("cancelled", "run aborted");
          }
          usage.inputTokens += output.usage.inputTokens;
          usage.outputTokens += output.usage.outputTokens;
          tracker.record(output.usage);
          onEvent?.({ type: "usage", usage: output.usage });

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
            onEvent?.({
              type: "run_complete",
              stopReason: "end_turn",
              usage,
              durationMs: Date.now() - startedAt,
              model: (model as ModelInfo).slug,
              contextPercent: contextPercent(),
            });
            return { text: output.text, stopReason: "end_turn", usage };
          }

          for (const call of output.calls) {
            if (signal.aborted) {
              throw new MorseError("cancelled", "run aborted");
            }
            const signature = callSignature(call);
            if (signature === lastSignature) repeated += 1;
            else {
              lastSignature = signature;
              repeated = 1;
            }
            const info = preview(call);
            const result: ToolResult =
              repeated > MAX_REPEATED_CALLS
                ? {
                    ok: false,
                    error: `the same tool call was requested ${repeated} times in a row; you are likely stuck in a loop. Change approach or ask the user what to do next.`,
                  }
                : await dispatch(call, signal);
            onEvent?.({ type: "tool_call", call: info });
            onEvent?.({ type: "tool_result", call: info, result });
            history.push({ kind: "tool_round", call, result });
            if (signal.aborted) {
              throw new MorseError("cancelled", "run aborted");
            }
          }
        }

        onEvent?.({
          type: "run_complete",
          stopReason: "turn_limit",
          usage,
          durationMs: Date.now() - startedAt,
          model: (model as ModelInfo).slug,
          contextPercent: contextPercent(),
        });
        return { text: lastAssistantText(), stopReason: "turn_limit", usage };
      } finally {
        running = false;
      }
    },
    reset() {
      if (running) throw new Error("cannot reset while the agent is running");
      history = [];
      tracker.reset();
      cacheKey = crypto.randomUUID();
    },
    resume(items: readonly HistoryItem[]) {
      if (running) throw new Error("cannot resume while the agent is running");
      history = [...items];
      tracker.reset();
      cacheKey = crypto.randomUUID();
    },
  };
}

function preview(call: ToolCall): ToolCallInfo {
  return {
    name: call.name,
    args: "args" in call ? call.args : { error: call.argsError },
  };
}

/** The default model backend reads the host's hot slot at call time. */
function defaultModelProvider(): ModelProvider {
  return {
    streamTurn: (request) => hot.requestTurn(request),
  };
}

/** The default catalog reads the host's hot slot at call time. */
function defaultModelCatalog(
  credentials: CredentialSource,
  baseUrl?: string,
): ModelCatalog {
  return {
    list: () => hot.fetchModels(credentials, baseUrl),
  };
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      resolve();
    }
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/** Transient failures worth one retry: drops, 5xx, and 429s. */
function isTransient(error: MorseError): boolean {
  if (error.kind === "network") return true;
  if (error.kind === "provider") {
    const match = /\((\d{3})\)/.exec(error.message);
    const status = match === null ? 0 : Number(match[1]);
    return status === 429 || status >= 500;
  }
  return false;
}

/** A stable identity for a call, so repeated requests compare equal. */
function callSignature(call: ToolCall): string {
  if (!("args" in call)) return `${call.name}\u0000${call.argsError}`;
  return `${call.name}\u0000${stableStringify(call.args)}`;
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.keys(value as Record<string, unknown>)
      .sort()
      .map(
        (key) =>
          `${JSON.stringify(key)}:${stableStringify((value as Record<string, unknown>)[key])}`,
      );
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}
