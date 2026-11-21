import type { z } from "zod";
import type { ApprovalGate } from "../ports/approval";
import type { CredentialSource } from "../ports/credentials";
import type { FileSystem } from "../ports/fs";
import type { ModelCatalog, ModelProvider } from "../ports/model";
import type { CommandRunner, ShellKind } from "../ports/runner";

export type AbsolutePath = string & { readonly __absolute: unique symbol };

export function absolutePath(value: string): AbsolutePath {
  if (value.trim() === "") throw new Error("path must not be empty");
  return value as AbsolutePath;
}

export type AccountId = string & { readonly __account: unique symbol };

export type StopReason = "end_turn" | "turn_limit" | "context_limit";

export type Usage = { inputTokens: number; outputTokens: number };

export type ToolResult =
  { ok: true; output: string } | { ok: false; error: string };

export type ToolCall =
  | { id: string; name: string; args: Record<string, unknown> }
  | { id: string; name: string; argsError: string };

/** Encrypted reasoning the backend may require replayed on later turns. */
export type OpaqueReasoning = unknown;

export type HistoryItem =
  | { role: "user"; text: string }
  | {
      role: "assistant";
      text: string;
      continuation?: readonly OpaqueReasoning[];
    }
  | { kind: "tool_round"; call: ToolCall; result: ToolResult }
  | { role: "summary"; text: string };

export type ApprovalRequest = {
  command: string;
  cwd: string;
};

export type ToolContext = {
  cwd: AbsolutePath;
  shell: ShellKind;
  signal: AbortSignal;
  /** Asks the human whether a command may run. Resolving false denies it. */
  approve: (request: ApprovalRequest) => Promise<boolean>;
  /** Filesystem the file tools read and write through. */
  fs: FileSystem;
  /** Runs the shell command of the `bash` tool. */
  runner: CommandRunner;
};

/**
 * The capabilities `createAgent` wires from outside. Every field has a
 * default pointing at today's implementation; hosts inject their own where
 * they need different ones.
 */
export type Deps = {
  /** The model backend; today's Codex Responses adapter. */
  model: ModelProvider;
  /** Bearer-token source; today's Codex login. */
  credentials: CredentialSource;
  /** Loads the model catalog used for selection and context budget. */
  models: ModelCatalog;
  /** Filesystem for the file tools; today's `node:fs/promises` adapter. */
  fs: FileSystem;
  /** Shell command runner; today's spawn-based runner. */
  shell: CommandRunner;
  /** Approval gate; today's default denies everything. */
  approval: ApprovalGate;
};

export type ToolCallInfo = {
  name: string;
  /** The parsed arguments. The CLI formats them for the human. */
  args: Record<string, unknown>;
};

export type AgentEvent =
  | { type: "user_message"; text: string }
  | { type: "run_start" }
  | { type: "reasoning_delta"; text: string }
  | { type: "assistant_text_delta"; text: string }
  | { type: "tool_call"; call: ToolCallInfo }
  | { type: "tool_result"; call: ToolCallInfo; result: ToolResult }
  | { type: "usage"; usage: Usage }
  | { type: "compaction"; removed: number }
  | {
      type: "run_complete";
      stopReason: StopReason;
      usage: Usage;
      durationMs: number;
      model: string;
      contextPercent: number;
    };

export type RunOptions = {
  onEvent?: (event: AgentEvent) => void;
  signal?: AbortSignal;
};

export type RunResult = {
  text: string;
  stopReason: StopReason;
  usage: Usage;
};

export type AgentConfig = {
  cwd?: string;
  model?: string;
  reasoning?: { effort?: string; summaries?: boolean };
  extraInstructions?: string;
  shell?: ShellKind;
  maxTurns?: number;
  authFile?: string;
  /** Overrides the Codex backend. Used by the offline loop test. */
  baseUrl?: string;
  /** Decides whether a command may run. Without one, anything that is not a known read-only command is denied. */
  approve?: (request: ApprovalRequest) => Promise<boolean>;
  /** Injects capabilities with today's implementations as defaults. */
  deps?: Partial<Deps>;
};

export type Tool<A = unknown> = {
  name: string;
  description: string;
  schema: z.ZodType<A>;
  execute(args: A, ctx: ToolContext): Promise<ToolResult>;
};
