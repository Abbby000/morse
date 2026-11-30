import { readFile } from "node:fs/promises";
import type { HistoryItem, ToolResult } from "@morse/core";

type ToolRound = Extract<HistoryItem, { kind: "tool_round" }>;
type Call = ToolRound["call"];

/** A recording that could not be read. The message names the file and the line. */
export class ResumeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ResumeError";
  }
}

export type Recording = {
  /** The rebuilt conversation, ready for `agent.resume`. */
  items: HistoryItem[];
  userMessages: number;
  assistantMessages: number;
  toolRounds: number;
  /** Tool calls that never got a result. They are left out of the history. */
  droppedCalls: number;
  /** Event types this build does not know. They carry no history. */
  unknownTypes: string[];
};

function parseCheckpoint(text: string, source: string): Recording | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const record = asRecord(parsed);
  if (record === null || record["version"] !== 1) return null;
  if (!Array.isArray(record["history"])) return null;
  const history = record["history"] as unknown[];
  const items: HistoryItem[] = [];
  for (const item of history) {
    const entry = asRecord(item);
    if (entry === null) continue;
    if (entry["kind"] === "tool_round") {
      const call = readCall(entry["call"], source, 1);
      const result = readResult(entry["result"], source, 1);
      items.push({
        kind: "tool_round",
        call: { id: call.id ?? "call", name: call.name, args: call.args },
        result,
      });
      continue;
    }
    const role = entry["role"];
    if (role !== "user" && role !== "assistant" && role !== "summary") {
      continue;
    }
    const messageText = entry["text"];
    if (typeof messageText !== "string") continue;
    if (role === "assistant") {
      const continuation = Array.isArray(entry["continuation"])
        ? (entry["continuation"] as readonly unknown[])
        : undefined;
      items.push({ role, text: messageText, continuation });
    } else {
      items.push({ role, text: messageText } as HistoryItem);
    }
  }
  let userMessages = 0;
  let assistantMessages = 0;
  let toolRounds = 0;
  for (const item of items) {
    if ("kind" in item) toolRounds += 1;
    else if (item.role === "user") userMessages += 1;
    else if (item.role === "assistant") assistantMessages += 1;
  }
  if (items.length === 0) return null;
  return {
    items,
    userMessages,
    assistantMessages,
    toolRounds,
    droppedCalls: 0,
    unknownTypes: [],
  };
}

/**
 * Rebuilds a conversation from a recorded session.
 *
 * The recording is a list of events, so the history is folded out of them:
 * a user message is one item, the text deltas of a turn are one assistant
 * item, and a tool call with its result is one atomic tool round.
 */
export async function readRecording(path: string): Promise<Recording> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    throw new ResumeError(
      `cannot read ${path}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const checkpoint = parseCheckpoint(text, path);
  if (checkpoint !== null) return checkpoint;
  return parseRecording(text, path);
}

/** The same fold, over the text of a recording. */
export function parseRecording(text: string, source = "recording"): Recording {
  const items: HistoryItem[] = [];
  const unknownTypes: string[] = [];

  let textBuffer = "";
  let pendingCall: Call | null = null;
  let callCount = 0;
  let droppedCalls = 0;
  let userMessages = 0;
  let assistantMessages = 0;
  let toolRounds = 0;

  const flushText = (): void => {
    if (textBuffer.length === 0) return;
    items.push({ role: "assistant", text: textBuffer });
    assistantMessages += 1;
    textBuffer = "";
  };

  const dropPendingCall = (): void => {
    if (!pendingCall) return;
    pendingCall = null;
    droppedCalls += 1;
  };

  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index] ?? "";
    if (raw.trim() === "") continue;
    const line = index + 1;

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      fail(
        source,
        line,
        `invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    const event = asRecord(parsed);
    if (!event) fail(source, line, "not a JSON object");
    const type = event["type"];
    if (typeof type !== "string") fail(source, line, "missing an event type");

    switch (type) {
      case "user_message": {
        const text = event["text"];
        if (typeof text !== "string") {
          fail(source, line, "user_message is missing its text");
        }
        flushText();
        items.push({ role: "user", text });
        userMessages += 1;
        break;
      }
      case "assistant_text_delta": {
        const delta = event["text"];
        if (typeof delta !== "string") {
          fail(source, line, "assistant_text_delta is missing its text");
        }
        textBuffer += delta;
        break;
      }
      case "reasoning_delta": {
        // Reasoning is not part of the answer and never reaches the history.
        break;
      }
      case "assistant_reset": {
        textBuffer = "";
        break;
      }
      case "tool_call": {
        const call = readCall(event["call"], source, line);
        flushText();
        dropPendingCall();
        callCount += 1;
        pendingCall = {
          id: call.id ?? `call-${callCount}`,
          name: call.name,
          args: call.args,
        };
        break;
      }
      case "tool_result": {
        const result = readResult(event["result"], source, line);
        if (!pendingCall) {
          fail(source, line, "tool_result has no matching tool_call");
        }
        items.push({ kind: "tool_round", call: pendingCall, result });
        toolRounds += 1;
        pendingCall = null;
        break;
      }
      case "run_start":
      case "usage":
      case "compaction":
      case "checkpoint_failed":
        break;
      case "run_complete": {
        flushText();
        break;
      }
      default: {
        if (!unknownTypes.includes(type)) unknownTypes.push(type);
        break;
      }
    }
  }

  flushText();
  // A run that was cut short leaves a call without its result. Half of a tool
  // round is not a history item, so the call is dropped rather than committed.
  dropPendingCall();

  if (items.length === 0) {
    throw new ResumeError(`${source}: the recording holds no conversation`);
  }

  return {
    items,
    userMessages,
    assistantMessages,
    toolRounds,
    droppedCalls,
    unknownTypes,
  };
}

type RecordedCall = {
  id: string | null;
  name: string;
  args: Record<string, unknown>;
};

function readCall(value: unknown, source: string, line: number): RecordedCall {
  const call = asRecord(value);
  if (!call) fail(source, line, "tool call is missing");
  const name = call["name"];
  if (typeof name !== "string" || name === "") {
    fail(source, line, "tool call is missing its name");
  }
  const rawArgs = call["args"];
  const args = rawArgs === undefined ? {} : asRecord(rawArgs);
  if (!args) fail(source, line, `tool call ${name} has malformed arguments`);
  const id = call["id"];
  return {
    id: typeof id === "string" && id !== "" ? id : null,
    name,
    args,
  };
}

function readResult(value: unknown, source: string, line: number): ToolResult {
  const result = asRecord(value);
  if (!result) fail(source, line, "tool_result is missing its result");
  const ok = result["ok"];
  if (ok === true) {
    const output = result["output"];
    if (typeof output !== "string") {
      fail(source, line, "tool_result is missing its output");
    }
    return { ok: true, output };
  }
  if (ok === false) {
    const error = result["error"];
    if (typeof error !== "string") {
      fail(source, line, "tool_result is missing its error");
    }
    return { ok: false, error };
  }
  fail(source, line, "tool_result has no ok flag");
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function fail(source: string, line: number, detail: string): never {
  throw new ResumeError(`${source}:${line}: ${detail}`);
}
