import type { AgentEvent, ToolResult } from "@morse/core";

/**
 * The parts of the CLI that stay put while modules are replaced.
 *
 * The style helpers and the run state live here because a reloaded module is a
 * different object. Anything that must survive a reload is reached through
 * this file, whose identity never changes.
 */
export type Style = {
  paint(text: string, code: string): string;
  dim(text: string): string;
  bold(text: string): string;
  accent(text: string): string;
  failure(text: string): string;
  success(text: string): string;
  terminalWidth(): number;
  truncate(text: string, width: number): string;
  toolSummary(name: string, args: Record<string, unknown>): string;
  resultLines(name: string, result: ToolResult): string[];
  formatTokens(count: number): string;
};

const plain = (text: string): string => text;

export const style: Style = {
  paint: plain,
  dim: plain,
  bold: plain,
  accent: plain,
  failure: plain,
  success: plain,
  terminalWidth: () => 80,
  truncate: (text: string) => text,
  toolSummary: () => "",
  resultLines: () => [],
  formatTokens: (count: number) => String(count),
};

export const colorEnabled =
  process.stdout.isTTY === true && process.env["NO_COLOR"] === undefined;

export const session = {
  /** Replaced when the renderer is reloaded. */
  render: (_event: AgentEvent): void => {},
  reasoning: false,
  turns: 0,
  startedAt: 0,
  atLineStart: true,
};
