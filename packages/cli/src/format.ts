import { colorEnabled, style } from "./session";
import { ANSI, THEME } from "./theme";
import type { ToolResult } from "@morse/core";

export function paint(text: string, code: string): string {
  return colorEnabled ? `${code}${text}${ANSI.reset}` : text;
}

export function dim(text: string): string {
  return paint(text, ANSI.dim);
}

export function bold(text: string): string {
  return paint(text, ANSI.bold);
}

export function accent(text: string): string {
  return paint(text, THEME.accent.ansi);
}

export function success(text: string): string {
  return paint(text, THEME.success.ansi);
}

export function failure(text: string): string {
  return paint(text, THEME.error.ansi);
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
    case "write": {
      const files = args.files;
      if (!Array.isArray(files)) return "";
      return files
        .map((file) => (file as { path?: unknown } | null)?.path)
        .filter((path): path is string => typeof path === "string")
        .join(", ");
    }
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
    case "write":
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
    success,
    failure,
    terminalWidth,
    truncate,
    toolSummary,
    resultLines,
    formatTokens,
  });
}

installStyle();
