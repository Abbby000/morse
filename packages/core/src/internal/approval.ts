/**
 * Decides whether a shell command needs a human to approve it.
 *
 * The rule is deliberately blunt. A command is auto-approved only when every
 * segment of it is a known read-only command. Interpreters and version
 * control tools can execute arbitrary code, so they always ask, even when the
 * command looks harmless.
 */
import type { ApprovalRequest } from "./types";

export { type ApprovalRequest };

const READ_ONLY_COMMANDS = new Set([
  "awk",
  "basename",
  "cat",
  "cksum",
  "cmp",
  "column",
  "comm",
  "cut",
  "date",
  "df",
  "diff",
  "dirname",
  "du",
  "echo",
  "env",
  "fd",
  "file",
  "find",
  "grep",
  "head",
  "jq",
  "ls",
  "nl",
  "od",
  "printenv",
  "pwd",
  "realpath",
  "rg",
  "sed",
  "sort",
  "stat",
  "tail",
  "tr",
  "tree",
  "type",
  "uniq",
  "wc",
  "where",
  "which",
  "xxd",
]);

const OPERATORS = ["&&", "||", "|", ";", "\n"];

/** Splits a command into the parts the shell would run separately. */
export function splitSegments(command: string): string[] {
  const segments: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;

  for (let index = 0; index < command.length; index += 1) {
    const char = command[index]!;

    if (quote) {
      current += char;
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }
    if (char === "\\" && index + 1 < command.length) {
      current += char + command[index + 1]!;
      index += 1;
      continue;
    }

    const operator = OPERATORS.find((candidate) =>
      command.startsWith(candidate, index),
    );
    if (operator) {
      if (current.trim().length > 0) segments.push(current.trim());
      current = "";
      index += operator.length - 1;
      continue;
    }
    current += char;
  }
  if (current.trim().length > 0) segments.push(current.trim());
  return segments;
}

/** The command word of a segment, skipping leading environment assignments. */
function commandWord(segment: string): string {
  const words = segment.split(/\s+/).filter((word) => word.length > 0);
  for (const word of words) {
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(word)) continue;
    if (word.includes("=") && !word.startsWith("-")) continue;
    return word.replace(/^["']|["']$/g, "");
  }
  return "";
}

export function needsApproval(command: string): boolean {
  const segments = splitSegments(command);
  if (segments.length === 0) return true;
  return segments.some((segment) => {
    const word = commandWord(segment);
    if (word.length === 0) return true;
    const base = word.split("/").pop() ?? word;
    return !READ_ONLY_COMMANDS.has(base.toLowerCase());
  });
}
