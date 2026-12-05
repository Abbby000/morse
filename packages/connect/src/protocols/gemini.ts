import { MorseError } from "@morse/core/errors";
import type {
  HistoryItem,
  ToolCall,
  ToolSchema,
  TurnOutput,
  Usage,
} from "@morse/core";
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
} from "./transport";
import type {
  ProviderAdapter,
  ProviderDefinition,
  RoutedTurnRequest,
} from "./types";

type Part = Record<string, unknown>;

async function fetchModels(
  provider: ProviderDefinition,
  secret: string,
  signal?: AbortSignal,
): Promise<readonly DiscoveredModel[]> {
  const body = await fetchJson(provider, modelsUrl(provider), secret, signal);
  if (!isRecord(body) || !Array.isArray(body["models"])) {
    throw new MorseError(
      "provider",
      `${provider.label} model catalog had no models array`,
    );
  }
  const out: DiscoveredModel[] = [];
  for (const raw of body["models"]) {
    if (!isRecord(raw)) continue;
    const methods = Array.isArray(raw["supportedGenerationMethods"])
      ? raw["supportedGenerationMethods"]
      : [];
    if (!methods.includes("generateContent")) continue;
    const name = stringOf(raw, "name") ?? "";
    if (name === "") continue;
    const externalId = name.startsWith("models/") ? name.slice(7) : name;
    out.push({
      externalId,
      displayName: stringOf(raw, "displayName") ?? externalId,
      contextWindow: numberOr(raw, "inputTokenLimit", 128_000),
      reasoningLevels: [],
      priority: out.length + 1,
      supportedInApi: true,
    });
  }
  return out;
}

function textPart(text: string): Part {
  return { text };
}

function toolCallPart(call: ToolCall): Part {
  return {
    functionCall: {
      name: call.name,
      args: "args" in call ? call.args : {},
    },
  };
}

function toolResultPart(call: ToolCall, output: string): Part {
  return {
    functionResponse: {
      name: call.name,
      response: { output },
    },
  };
}

function encodeHistory(
  history: readonly HistoryItem[],
  instructions: string,
): readonly Record<string, unknown>[] {
  const contents: Record<string, unknown>[] = [];
  for (const item of history) {
    if ("kind" in item) {
      const { call, result } = item;
      contents.push({
        role: "model",
        parts: [toolCallPart(call)],
      });
      contents.push({
        role: "user",
        parts: [
          toolResultPart(
            call,
            result.ok ? result.output : `ERROR: ${result.error}`,
          ),
        ],
      });
      continue;
    }
    if (item.role === "assistant") {
      contents.push({
        role: "model",
        parts: item.text.length > 0 ? [textPart(item.text)] : [],
      });
      continue;
    }
    const text =
      item.role === "summary"
        ? `Summary of the earlier work in this session:\n${item.text}`
        : item.text;
    contents.push({ role: "user", parts: [textPart(text)] });
  }
  if (contents.length === 0) {
    contents.push({ role: "user", parts: [textPart(instructions)] });
  }
  return contents;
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
  const declarations: readonly Record<string, unknown>[] = request.tools.map(
    (tool: ToolSchema) => ({
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    }),
  );
  const body: Record<string, unknown> = {
    contents: encodeHistory(request.history, request.instructions),
    systemInstruction: { parts: [textPart(request.instructions)] },
    tools:
      declarations.length > 0 ? [{ functionDeclarations: declarations }] : [],
    generationConfig: { temperature: 0.2 },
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
  const calls: ToolCall[] = [];
  try {
    for await (const data of parseSse(
      response.body as ReadableStream<Uint8Array>,
    )) {
      linked.reset();
      const frame = decode(data);
      if (frame === null) continue;
      if (isRecord(frame["usageMetadata"])) {
        const metadata = frame["usageMetadata"];
        usage = {
          inputTokens: numberOr(
            metadata,
            "promptTokenCount",
            usage.inputTokens,
          ),
          outputTokens: numberOr(
            metadata,
            "candidatesTokenCount",
            usage.outputTokens,
          ),
        };
      }
      const candidates = frame["candidates"];
      if (!Array.isArray(candidates)) continue;
      for (const raw of candidates) {
        if (!isRecord(raw) || !isRecord(raw["content"])) continue;
        const parts = raw["content"]["parts"];
        if (!Array.isArray(parts)) continue;
        for (const part of parts) {
          if (!isRecord(part)) continue;
          const value = stringOf(part, "text") ?? "";
          if (value !== "") {
            text += value;
            request.onDelta({ kind: "text", text: value });
          }
          if (isRecord(part["functionCall"])) {
            const call = part["functionCall"];
            const name = stringOf(call, "name") ?? "";
            const args = isRecord(call["args"]) ? call["args"] : {};
            calls.push({ id: `call_${calls.length}`, name, args });
          }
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

  return { text, calls, continuation: [], usage };
}

export const geminiAdapter: ProviderAdapter = {
  protocol: "gemini-generate-content",
  fetchModels,
  streamTurn,
};
