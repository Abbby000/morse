import type { AgentEvent } from "@morse/core";
import {
  accent,
  bold,
  dim,
  failure,
  formatTokens,
  resultLines,
  terminalWidth,
  toolSummary,
  truncate,
} from "./format";

const MARKER = "●";
const BRANCH = "⎿";
const MAX_RESULT_LINES = 8;

const options = { reasoning: false };

type RunState = { turns: number; startedAt: number; atLineStart: boolean };
const state: RunState = { turns: 0, startedAt: 0, atLineStart: true };

function write(text: string): void {
  process.stdout.write(text);
  state.atLineStart = text.endsWith("\n");
}

export function setReasoningVisible(value: boolean): void {
  options.reasoning = value;
}

export function render(event: AgentEvent): void {
  switch (event.type) {
    case "run_start":
      state.turns = 0;
      state.startedAt = Date.now();
      state.atLineStart = true;
      write(`${dim("· working")}\n`);
      break;
    case "reasoning_delta":
      if (options.reasoning) write(dim(event.text));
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
      state.turns += 1;
      break;
    case "compaction":
      write(`${dim(`  ${BRANCH}  compacted ${event.removed} older items`)}\n`);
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

function toolLine(name: string, args: Record<string, unknown>): string {
  const summary = toolSummary(name, args);
  const head = `${accent(MARKER)} ${bold(name)}`;
  if (summary.length === 0) return `${head}\n`;
  const room = Math.max(20, terminalWidth() - name.length - 5);
  return `${head}  ${truncate(summary, room)}\n`;
}

function resultBlock(
  name: string,
  result: { ok: true; output: string } | { ok: false; error: string },
): string {
  const lines = resultLines(name, result);
  if (lines.length === 0) return "";
  const shown = lines.slice(0, MAX_RESULT_LINES);
  const hidden = lines.length - shown.length;
  const paint = result.ok ? dim : failure;
  const body = shown
    .map((line) => `  ${dim(BRANCH)}  ${paint(line)}`)
    .join("\n");
  const more =
    hidden > 0 ? `\n  ${dim(BRANCH)}  ${dim(`… ${hidden} more lines`)}` : "";
  return `${body}${more}\n`;
}

function runSummary(event: {
  stopReason: string;
  usage: { inputTokens: number; outputTokens: number };
  durationMs: number;
}): string {
  const seconds = (event.durationMs / 1000).toFixed(1);
  const parts = [
    `${state.turns} ${state.turns === 1 ? "turn" : "turns"}`,
    `${formatTokens(event.usage.inputTokens)} in / ${formatTokens(event.usage.outputTokens)} out`,
    `${seconds}s`,
  ];
  if (event.stopReason !== "end_turn") parts.push(event.stopReason);
  const prefix = state.atLineStart ? "" : "\n";
  return `${prefix}${dim(`  ${parts.join(" · ")}`)}\n`;
}
