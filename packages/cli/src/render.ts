import type { AgentEvent } from "@morse/core";
import { session, style } from "./session";

const MARKER = "●";
const BRANCH = "⎿";
const MAX_RESULT_LINES = 8;

export function setReasoningVisible(value: boolean): void {
  session.reasoning = value;
}

export function render(event: AgentEvent): void {
  switch (event.type) {
    case "run_start":
      session.turns = 0;
      session.startedAt = Date.now();
      session.atLineStart = true;
      write(`${style.dim("· working")}\n`);
      break;
    case "reasoning_delta":
      if (session.reasoning) write(style.dim(event.text));
      break;
    case "assistant_text_delta":
      write(event.text);
      break;
    case "tool_call":
      write(toolLine(event.call.name, event.call.args));
      break;
    case "tool_result":
      write(resultBlock(event.call.name, event.result));
      break;
    case "usage":
      session.turns += 1;
      break;
    case "compaction":
      write(
        `${style.dim(`  ${BRANCH}  compacted ${event.removed} older items`)}\n`,
      );
      break;
    case "run_complete":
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
  const head = `${style.accent(MARKER)} ${style.bold(name)}`;
  if (summary.length === 0) return `${head}\n`;
  const room = Math.max(20, style.terminalWidth() - name.length - 5);
  return `${head}  ${style.truncate(summary, room)}\n`;
}

function resultBlock(
  name: string,
  result: { ok: true; output: string } | { ok: false; error: string },
): string {
  const lines = style.resultLines(name, result);
  if (lines.length === 0) return "";
  const shown = lines.slice(0, MAX_RESULT_LINES);
  const hidden = lines.length - shown.length;
  const paint = result.ok ? style.dim : style.failure;
  const body = shown
    .map((line) => `  ${style.dim(BRANCH)}  ${paint(line)}`)
    .join("\n");
  const more =
    hidden > 0
      ? `\n  ${style.dim(BRANCH)}  ${style.dim(`… ${hidden} more lines`)}`
      : "";
  return `${body}${more}\n`;
}

function runSummary(event: {
  stopReason: string;
  usage: { inputTokens: number; outputTokens: number };
  durationMs: number;
}): string {
  const seconds = (event.durationMs / 1000).toFixed(1);
  const parts = [
    `${session.turns} ${session.turns === 1 ? "turn" : "turns"}`,
    `${style.formatTokens(event.usage.inputTokens)} in / ${style.formatTokens(event.usage.outputTokens)} out`,
    `${seconds}s`,
  ];
  if (event.stopReason !== "end_turn") parts.push(event.stopReason);
  const prefix = session.atLineStart ? "" : "\n";
  return `${prefix}${style.dim(`  ${parts.join(" · ")}`)}\n`;
}
