import type { AgentEvent } from "@morse/core";
import "./format";
import { session, style } from "./session";

const MARKER = "●";
const BRANCH = "└─";
const FRAME = "│";
const MAX_RESULT_LINES = 8;
let pendingText = "";

export function setReasoningVisible(value: boolean): void {
  session.reasoning = value;
}

function flushPending(force = false): void {
  if (pendingText.length === 0) return;
  if (force) {
    write(pendingText);
    pendingText = "";
    return;
  }
  const cut = pendingText.lastIndexOf("\n");
  if (cut >= 0) {
    write(pendingText.slice(0, cut + 1));
    pendingText = pendingText.slice(cut + 1);
  }
  if (pendingText.length >= style.terminalWidth()) {
    write(pendingText);
    pendingText = "";
  }
}

export function render(event: AgentEvent): void {
  switch (event.type) {
    case "run_start":
      session.turns = 0;
      session.startedAt = Date.now();
      session.atLineStart = true;
      pendingText = "";
      write(
        `${style.accent("╭─")} ${style.bold("MORSE")} ${style.dim("· working")}\n`,
      );
      break;
    case "user_message":
      break;
    case "reasoning_delta":
      if (session.reasoning) write(style.dim(event.text));
      break;
    case "assistant_text_delta":
      pendingText += event.text;
      flushPending();
      break;
    case "assistant_reset":
      pendingText = "";
      break;
    case "tool_call":
      flushPending(true);
      write(toolLine(event.call.name, event.call.args));
      break;
    case "tool_result":
      flushPending(true);
      write(resultBlock(event.call.name, event.result));
      break;
    case "usage":
      session.turns += 1;
      break;
    case "compaction":
      flushPending(true);
      write(
        `${style.dim(`  ${FRAME} ${BRANCH}  compacted ${event.removed} older items`)}\n`,
      );
      break;
    case "checkpoint_failed":
      flushPending(true);
      write(
        `${style.dim(`  ${FRAME} ${BRANCH}  checkpoint failed: ${event.error}`)}\n`,
      );
      break;
    case "run_complete":
      flushPending(true);
      write(runSummary(event));
      break;
    default: {
      const exhaustive: never = event;
      throw new Error(`unhandled event: ${JSON.stringify(exhaustive)}`);
    }
  }
}

function write(text: string): void {
  process.stdout.write(text);
  session.atLineStart = text.endsWith("\n");
}

function toolLine(name: string, args: Record<string, unknown>): string {
  const summary = style.toolSummary(name, args);
  const head = `${style.accent(`${FRAME} ${MARKER}`)} ${style.bold(name)}`;
  const prefix = session.atLineStart ? "" : "\n";
  if (summary.length === 0) return `${prefix}${head}\n`;
  const room = Math.max(20, style.terminalWidth() - name.length - 8);
  return `${prefix}${head}  ${style.truncate(summary, room)}\n`;
}

function resultBlock(
  name: string,
  result: { ok: true; output: string } | { ok: false; error: string },
): string {
  const lines = style.resultLines(name, result);
  if (lines.length === 0) return "";
  const shown = lines.slice(0, MAX_RESULT_LINES);
  const hidden = lines.length - shown.length;
  const paint = result.ok
    ? (text: string): string => style.dim(text)
    : (text: string): string => style.failure(text);
  const body = shown
    .map((line) => `  ${style.dim(`${FRAME} ${BRANCH}`)}  ${paint(line)}`)
    .join("\n");
  const more =
    hidden > 0
      ? `\n  ${style.dim(`${FRAME} ${BRANCH}`)}  ${style.dim(`… ${hidden} more lines`)}`
      : "";
  return `${body}${more}\n`;
}

function runSummary(event: {
  stopReason: string;
  usage: { inputTokens: number; outputTokens: number };
  durationMs: number;
  model: string;
  contextPercent: number;
}): string {
  const seconds = (event.durationMs / 1000).toFixed(1);
  const parts = [
    event.model,
    `ctx ${event.contextPercent}%`,
    `${session.turns} ${session.turns === 1 ? "turn" : "turns"}`,
    `${style.formatTokens(event.usage.inputTokens)} in / ${style.formatTokens(event.usage.outputTokens)} out`,
    `${seconds}s`,
  ];
  if (event.stopReason !== "end_turn") parts.push(event.stopReason);
  const prefix = session.atLineStart ? "" : "\n";
  return `${prefix}${style.dim(`  ${parts.join(" · ")}`)}\n${style.dim("╰─")}\n`;
}
