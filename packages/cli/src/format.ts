import { colorEnabled, style } from "./session";
import type { ToolResult } from "@morse/core";

const ESC = String.fromCharCode(27);
const RESET = `${ESC}[0m`;
const DIM = `${ESC}[2m`;
const BOLD = `${ESC}[1m`;
const CYAN = `${ESC}[36m`;
const RED = `${ESC}[31m`;

export function paint(text: string, code: string): string {
  return colorEnabled ? `${code}${text}${RESET}` : text;
}

export function dim(text: string): string {
  return paint(text, DIM);
}

export function bold(text: string): string {
  return paint(text, BOLD);
}

export function accent(text: string): string {
  return paint(text, CYAN);
}

export function failure(text: string): string {
  return paint(text, RED);
}

export function terminalWidth(): number {
  return process.stdout.columns ?? 80;
}

export function truncate(text: string, width: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= width) return flat;
  return `${flat.slice(0, Math.max(0, width - 1))}…`;
}

/** The one argument worth showing for a tool, in the shape a person reads. */
export function toolSummary(
  name: string,
  args: Record<string, unknown>,
): string {
  const path = typeof args.path === "string" ? args.path : undefined;
  switch (name) {
    case "read":
    case "edit":
      return path ?? "";
    case "list":
      return path ?? ".";
    case "bash":
      return typeof args.command === "string" ? args.command : "";
    default: {
      const json = JSON.stringify(args);
      return json === "{}" ? "" : json;
    }
  }
}

/** The lines worth showing under a tool line. */
export function resultLines(name: string, result: ToolResult): string[] {
  if (!result.ok) {
    return result.error.split("\n").filter((line) => line.trim().length > 0);
  }
  const output = result.output;
  switch (name) {
    case "read": {
      const count = output.split("\n").filter((line) => line.length > 0).length;
      return [`${count} lines`];
    }
    case "edit":
      return [output];
    case "bash": {
      const lines = output.split("\n").filter((line) => line.trim().length > 0);
      const last = lines[lines.length - 1] ?? "";
      const body = lines.slice(0, -1);
      return last.startsWith("exit code:") ? [...body, last] : lines;
    }
    case "list":
      return output.split("\n").filter((line) => line.trim().length > 0);
    default:
      return output.split("\n").filter((line) => line.trim().length > 0);
  }
}

export function formatTokens(count: number): string {
  if (count < 1000) return String(count);
  return `${(count / 1000).toFixed(1)}k`;
}

/**
 * Copies the current implementations into the stable slot the renderer reads.
 * A reloaded module runs this again, so the renderer picks up the new code
 * without the renderer itself being reloaded.
 */
export function installStyle(): void {
  Object.assign(style, {
    paint,
    dim,
    bold,
    accent,
    failure,
    terminalWidth,
    truncate,
    toolSummary,
    resultLines,
    formatTokens,
  });
}

installStyle();
