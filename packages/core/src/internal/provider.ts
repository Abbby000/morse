import { MorseError } from "./errors";
import { CODEX_BASE_URL } from "./platform";
import { parseSse } from "./sse";
import type {
  AccountId,
  HistoryItem,
  OpaqueReasoning,
  ToolCall,
  Usage,
} from "./types";

export type ToolSchema = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

export type TurnRequest = {
  history: readonly HistoryItem[];
  model: { slug: string };
  effort: string;
  summaries: boolean;
  tools: readonly ToolSchema[];
  instructions: string;
  cacheKey: string;
  bearer: string;
  account: AccountId;
  signal: AbortSignal;
  /** Overrides the Codex backend, used by the offline loop test. */
  baseUrl?: string;
  /** Replaces the stream-stall watchdog timeout, used by tests. */
  stallMs?: number;
  onDelta: (delta: { kind: "text" | "reasoning"; text: string }) => void;
};

export type TurnOutput = {
  text: string;
  calls: readonly ToolCall[];
  continuation: readonly OpaqueReasoning[];
  usage: Usage;
};

type WireItem = Record<string, unknown>;

/** No event on the stream for this long means the connection hung. */
const STREAM_STALL_MS = 120_000;

export async function requestTurn(request: TurnRequest): Promise<TurnOutput> {
  const body = {
    model: request.model.slug,
    stream: true,
    instructions: request.instructions,
    input: encodeHistory(request.history),
    tools: request.tools.map((tool) => ({
      type: "function",
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    })),
    tool_choice: "auto",
    parallel_tool_calls: false,
    ...(request.summaries
      ? { reasoning: { effort: request.effort, summary: "auto" } }
      : {}),
    store: false,
    prompt_cache_key: request.cacheKey,
  };

  // The user's signal and the stall watchdog share one stream signal.
  const stream = new AbortController();
  if (request.signal.aborted) stream.abort(request.signal.reason);
  request.signal.addEventListener(
    "abort",
    () => stream.abort(request.signal.reason),
    { once: true },
  );
  let stalled = false;
  let stallTimer: ReturnType<typeof setTimeout> | null = null;
  const resetStall = (): void => {
    if (stallTimer !== null) clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      stalled = true;
      stream.abort();
    }, request.stallMs ?? STREAM_STALL_MS);
  };
  const stopStall = (): void => {
    if (stallTimer !== null) {
      clearTimeout(stallTimer);
      stallTimer = null;
    }
  };

  let response: Response;
  try {
    resetStall();
    response = await fetch(`${request.baseUrl ?? CODEX_BASE_URL}/responses`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "text/event-stream",
        Authorization: `Bearer ${request.bearer}`,
        "ChatGPT-Account-ID": request.account,
      },
      body: JSON.stringify(body),
      signal: stream.signal,
    });
  } catch (cause) {
    stopStall();
    if (stalled || request.signal.aborted) {
      throw new MorseError("cancelled", "Codex request aborted.");
    }
    throw new MorseError("network", `Codex request failed: ${String(cause)}`);
  }
  resetStall();

  if (response.status === 401) {
    stopStall();
    throw new MorseError("auth", "Codex rejected the access token.");
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    stopStall();
    throw new MorseError(
      "provider",
      `Codex request failed (${response.status})${detail ? `: ${detail.slice(0, 300)}` : ""}`,
    );
  }
  if (!response.body) {
    stopStall();
    throw new MorseError("provider", "Codex returned an empty response body");
  }

  let text = "";
  const calls: ToolCall[] = [];
  const continuation: OpaqueReasoning[] = [];
  let usage: Usage = { inputTokens: 0, outputTokens: 0 };

  try {
    for await (const frame of parseSse(response.body)) {
      resetStall();
      const event = decodeEvent(frame.data);
      if (!event) continue;
      switch (event.type) {
        case "response.output_text.delta": {
          const delta = readString(event, "delta");
          text += delta;
          request.onDelta({ kind: "text", text: delta });
          break;
        }
        case "response.reasoning_summary_text.delta": {
          const delta = readString(event, "delta");
          request.onDelta({ kind: "reasoning", text: delta });
          break;
        }
        case "response.output_item.done": {
          const item = event.item as WireItem;
          const kind = typeof item.type === "string" ? item.type : "";
          if (kind === "function_call") {
            calls.push(toToolCall(item));
          } else if (kind === "reasoning") {
            continuation.push(item);
          } else if (kind === "message") {
            const message = messageText(item);
            if (message.length > text.length) {
              text = message;
            }
          }
          break;
        }
        case "response.completed":
          usage = readUsage(event.response);
          break;
        case "response.failed":
          throw new MorseError("provider", readFailure(event.response));
        default:
          break;
      }
    }
  } catch (cause) {
    if (stalled || request.signal.aborted) {
      throw new MorseError("cancelled", "Codex request aborted.");
    }
    throw cause;
  } finally {
    stopStall();
  }

  return { text, calls, continuation, usage };
}

function decodeEvent(data: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(data) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function readString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === "string" ? value : "";
}

function readUsage(response: unknown): Usage {
  if (!response || typeof response !== "object")
    return { inputTokens: 0, outputTokens: 0 };
  const usage = (response as Record<string, unknown>).usage;
  if (!usage || typeof usage !== "object")
    return { inputTokens: 0, outputTokens: 0 };
  const record = usage as Record<string, unknown>;
  const input =
    typeof record.input_tokens === "number" ? record.input_tokens : 0;
  const output =
    typeof record.output_tokens === "number" ? record.output_tokens : 0;
  return { inputTokens: input, outputTokens: output };
}

function readFailure(response: unknown): string {
  if (!response || typeof response !== "object")
    return "Codex reported a failed response";
  const error = (response as Record<string, unknown>).error;
  if (error && typeof error === "object") {
    const message = (error as Record<string, unknown>).message;
    if (typeof message === "string")
      return `Codex reported a failed response: ${message}`;
  }
  return "Codex reported a failed response";
}

function messageText(item: WireItem): string {
  const content = item.content;
  if (!Array.isArray(content)) return "";
  let text = "";
  for (const part of content) {
    if (part && typeof part === "object") {
      const value = (part as Record<string, unknown>).text;
      if (typeof value === "string") text += value;
    }
  }
  return text;
}

function toToolCall(item: WireItem): ToolCall {
  const id =
    typeof item.call_id === "string"
      ? item.call_id
      : typeof item.id === "string"
        ? item.id
        : "";
  const name = typeof item.name === "string" ? item.name : "";
  const rawArgs = typeof item.arguments === "string" ? item.arguments : "{}";
  try {
    const parsed = JSON.parse(rawArgs) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { id, name, argsError: "arguments were not a JSON object" };
    }
    return { id, name, args: parsed as Record<string, unknown> };
  } catch (error) {
    return {
      id,
      name,
      argsError: `arguments were not valid JSON: ${String(error)}`,
    };
  }
}

export function encodeHistory(history: readonly HistoryItem[]): WireItem[] {
  const items: WireItem[] = [];
  for (const item of history) {
    if ("kind" in item) {
      const { call, result } = item;
      items.push({
        type: "function_call",
        call_id: call.id,
        name: call.name,
        arguments: "args" in call ? JSON.stringify(call.args) : "{}",
      });
      items.push({
        type: "function_call_output",
        call_id: call.id,
        output: result.ok ? result.output : `ERROR: ${result.error}`,
      });
      continue;
    }
    if (item.role === "summary") {
      items.push({
        type: "message",
        role: "user",
        content: [
          {
            type: "input_text",
            text: `Summary of the earlier work in this session:\n${item.text}`,
          },
        ],
      });
      continue;
    }
    if (item.role === "user") {
      items.push({
        type: "message",
        role: "user",
        content: [{ type: "input_text", text: item.text }],
      });
      continue;
    }
    for (const part of item.continuation ?? []) {
      items.push(part as WireItem);
    }
    items.push({
      type: "message",
      role: "assistant",
      content: [{ type: "output_text", text: item.text }],
    });
  }
  return items;
}
