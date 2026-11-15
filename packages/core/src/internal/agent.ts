import { createTokenSource, type TokenSource } from "./auth";
import { compact, createContextTracker, estimateTokens } from "./context";
import { MorseError } from "./errors";
import { baseInstructions } from "./instructions";
import {
  contextBudget,
  fetchModels,
  resolveModel,
  type ModelInfo,
} from "./models";
import { requestTurn, type ToolSchema, type TurnOutput } from "./provider";
import {
  CLIENT_VERSION,
  defaultAuthFile,
  resolveShell,
  type ShellKind,
} from "./platform";
import { runTool, toolDefinitions } from "./tools/index";
import {
  absolutePath,
  type AbsolutePath,
  type AccountId,
  type AgentConfig,
  type AgentEvent,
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
};

const DEFAULT_MAX_TURNS = 200;

export function createAgent(config: AgentConfig = {}): Agent {
  const cwd: AbsolutePath = absolutePath(config.cwd ?? process.cwd());
  const shell: ShellKind = resolveShell();
  const maxTurns = config.maxTurns ?? DEFAULT_MAX_TURNS;
  const schemas: readonly ToolSchema[] = toolDefinitions().map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
  }));

  let history: HistoryItem[] = [];
  let tokens: TokenSource | null = null;
  let model: ModelInfo | null = null;
  let instructions = "";
  let cacheKey = crypto.randomUUID();
  let running = false;
  const tracker = createContextTracker();

  async function ensureReady(): Promise<void> {
    const source = createTokenSource(
      config.authFile ? absolutePath(config.authFile) : defaultAuthFile(),
    );
    const catalog = await fetchModels(source, CLIENT_VERSION);
    const chosen = resolveModel(catalog, config.model);
    const addendum = config.extraInstructions
      ? `\n\n${config.extraInstructions}`
      : "";
    tokens = source;
    model = chosen;
    instructions = `${baseInstructions(shell)}${addendum}`;
  }

  async function requestOnce(
    bearer: string,
    account: AccountId,
    signal: AbortSignal,
    onEvent: ((event: AgentEvent) => void) | undefined,
  ): Promise<TurnOutput> {
    const current = model as ModelInfo;
    return requestTurn({
      history,
      model: { slug: current.slug },
      effort: config.reasoning?.effort ?? "high",
      summaries: config.reasoning?.summaries ?? false,
      tools: schemas,
      instructions,
      cacheKey,
      bearer,
      account,
      signal,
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
    const source = tokens as TokenSource;
    const { bearer, account } = await source.access();
    try {
      return await requestOnce(bearer, account, signal, onEvent);
    } catch (error) {
      if (error instanceof MorseError && error.kind === "auth") {
        await source.invalidate();
        const retry = await source.access();
        return await requestOnce(retry.bearer, retry.account, signal, onEvent);
      }
      throw error;
    }
  }

  function dispatch(call: ToolCall, signal: AbortSignal): Promise<ToolResult> {
    if (!("args" in call)) {
      return Promise.resolve({
        ok: false,
        error: `invalid arguments: ${call.argsError}`,
      });
    }
    const context: ToolContext = { cwd, shell, signal };
    return runTool(call.name, call.args, context);
  }

  return {
    async run(prompt: string, options: RunOptions = {}): Promise<RunResult> {
      if (running) throw new Error("agent is already running");
      running = true;
      const signal = options.signal ?? new AbortController().signal;
      const onEvent = options.onEvent;
      const usage: Usage = { inputTokens: 0, outputTokens: 0 };
      try {
        if (!tokens || !model) await ensureReady();
        history.push({ role: "user", text: prompt });

        for (let turnIndex = 0; turnIndex < maxTurns; turnIndex += 1) {
          const budget = contextBudget(model as ModelInfo);
          const size = Math.max(
            tracker.lastInputTokens(),
            estimateTokens(history),
          );
          if (size > budget) {
            const compacted = compact(history, budget);
            history = compacted.items;
            onEvent?.({ type: "compaction", removed: compacted.removed });
          }

          const output = await turn(signal, onEvent);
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
            return { text: output.text, stopReason: "end_turn", usage };
          }

          for (const call of output.calls) {
            const info = preview(call);
            onEvent?.({ type: "tool_call", call: info });
            const result = await dispatch(call, signal);
            onEvent?.({ type: "tool_result", call: info, result });
            history.push({ kind: "tool_round", call, result });
          }
        }

        return { text: "", stopReason: "turn_limit", usage };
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
  };
}

function preview(call: ToolCall): ToolCallInfo {
  const args = "args" in call ? JSON.stringify(call.args) : call.argsError;
  const text = args.length > 120 ? `${args.slice(0, 117)}...` : args;
  return { name: call.name, argsPreview: text };
}
