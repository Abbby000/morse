import { MorseError } from "@morse/core/errors";
import type { HistoryItem, ToolSchema, TurnOutput, Usage } from "@morse/core";
import type { DiscoveredModel } from "../domain";
import {
  chatUrl,
  fetchJson,
  fetchStream,
  isRecord,
  linkSignal,
  modelsUrl,
  numberOr,
  parseSse,
  stringOf,
  toolCallFrom,
} from "./transport";
import type {
  ProviderAdapter,
  ProviderDefinition,
  RoutedTurnRequest,
} from "./types";

type ClaudeBlock = { id: string; name: string; args: string };

async function fetchModels(
  provider: ProviderDefinition,
  secret: string,
  signal?: AbortSignal,
): Promise<readonly DiscoveredModel[]> {
  const body = await fetchJson(provider, modelsUrl(provider), secret, signal);
  if (!isRecord(body) || !Array.isArray(body["data"])) {
    throw new MorseError(
      "provider",
      `${provider.label} model catalog had no data array`,
    );
  }
  const out: DiscoveredModel[] = [];
  for (const raw of body["data"]) {
    if (!isRecord(raw)) continue;
    const id = stringOf(raw, "id");
    if (id === undefined || id === "") continue;
    const reasoning = /think|reason/i.test(id) ? ["low", "medium", "high"] : [];
    out.push({
      externalId: id,
      displayName: stringOf(raw, "display_name") ?? id,
      contextWindow: numberOr(raw, "context_window", 200_000),
      reasoningLevels: reasoning,
      priority: out.length + 1,
      supportedInApi: true,
    });
  }
  return out;
}

function inputOf(item: Extract<HistoryItem, { kind: "tool_round" }>): unknown {
  if (!("args" in item.call)) return {};
  return item.call.args;
}

function encodeHistory(
  history: readonly HistoryItem[],
): readonly Record<string, unknown>[] {
  const messages: Record<string, unknown>[] = [];
  for (const item of history) {
    if ("kind" in item) {
      const { call, result } = item;
      messages.push({
        role: "assistant",
        content: [
          {
            type: "tool_use",
            id: call.id,
            name: call.name,
            input: inputOf(item),
          },
        ],
      });
      messages.push({
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: call.id,
            content: result.ok ? result.output : `ERROR: ${result.error}`,
          },
        ],
      });
      continue;
    }
    if (item.role === "assistant") {
      messages.push({
        role: "assistant",
        content:
          item.text.length > 0 ? [{ type: "text", text: item.text }] : [],
      });
      continue;
    }
    const text =
      item.role === "summary"
        ? `Summary of the earlier work in this session:\n${item.text}`
        : item.text;
    messages.push({
      role: "user",
      content: [{ type: "text", text }],
    });
  }
  return messages;
}

function decode(data: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(data);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function streamTurn(input: RoutedTurnRequest): Promise<TurnOutput> {
  const request = input.request;
  const linked = linkSignal(request.signal, request.stallMs ?? 120_000);
  const maxTokens = Math.min(
    8192,
    Math.max(1024, Math.floor(input.model.contextWindow / 4)),
  );
  const tools: readonly Record<string, unknown>[] = request.tools.map(
    (tool: ToolSchema) => ({
      name: tool.name,
      description: tool.description,
      input_schema: tool.parameters,
    }),
  );
  const body: Record<string, unknown> = {
    model: input.externalId,
    max_tokens: maxTokens,
    stream: true,
    system: request.instructions,
    messages: encodeHistory(request.history),
    tools,
  };

  const response = await fetchStream(
    input.provider,
    chatUrl(input.provider, input.externalId),
    input.secret,
    linked.signal,
    JSON.stringify(body),
  );

  let text = "";
  let usage: Usage = { inputTokens: 0, outputTokens: 0 };
  const blocks = new Map<number, ClaudeBlock>();
  try {
    const body = response.body;
    if (body === null) {
      throw new MorseError(
        "provider",
        "The provider returned no response body.",
      );
    }
    for await (const data of parseSse(body)) {
      linked.reset();
      const frame = decode(data);
      if (frame === null) continue;
      const type = stringOf(frame, "type") ?? "";
      if (type === "message_delta" && isRecord(frame["usage"])) {
        usage = {
          ...usage,
          outputTokens: numberOr(
            frame["usage"],
            "output_tokens",
            usage.outputTokens,
          ),
        };
        continue;
      }
      if (type === "message_start" && isRecord(frame["message"])) {
        const messageUsage = frame["message"]["usage"];
        if (isRecord(messageUsage)) {
          usage = {
            inputTokens: numberOr(
              messageUsage,
              "input_tokens",
              usage.inputTokens,
            ),
            outputTokens: numberOr(
              messageUsage,
              "output_tokens",
              usage.outputTokens,
            ),
          };
        }
        continue;
      }
      if (type === "content_block_start" && isRecord(frame["content_block"])) {
        const block = frame["content_block"];
        if (stringOf(block, "type") !== "tool_use") continue;
        const index = numberOr(frame, "index", blocks.size);
        blocks.set(index, {
          id: stringOf(block, "id") ?? `call_${index}`,
          name: stringOf(block, "name") ?? "",
          args: "",
        });
        continue;
      }
      if (type !== "content_block_delta" || !isRecord(frame["delta"])) continue;
      const delta = frame["delta"];
      const kind = stringOf(delta, "type") ?? "";
      if (kind === "text_delta") {
        const value = stringOf(delta, "text") ?? "";
        if (value !== "") {
          text += value;
          request.onDelta({ kind: "text", text: value });
        }
        continue;
      }
      if (kind === "input_json_delta") {
        const index = numberOr(frame, "index", 0);
        const block = blocks.get(index);
        if (block !== undefined) {
          block.args += stringOf(delta, "partial_json") ?? "";
        }
      }
    }
  } catch (cause) {
    if (linked.stalled() || request.signal.aborted) {
      throw new MorseError(
        "cancelled",
        `${input.provider.label} request aborted`,
      );
    }
    throw cause;
  } finally {
    linked.clear();
  }

  return {
    text,
    calls: [...blocks.values()].map((block) =>
      toolCallFrom(block.id, block.name, block.args === "" ? "{}" : block.args),
    ),
    continuation: [],
    usage,
  };
}

export const anthropicAdapter: ProviderAdapter = {
  protocol: "anthropic-messages",
  fetchModels,
  streamTurn,
};
