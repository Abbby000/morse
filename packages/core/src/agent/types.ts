import type { z } from "zod";
import type { CapabilityRegistry } from "../capabilities";
import type { WorldModel } from "@morse/ontology";
import type { PolicyEnforcementPoint } from "../policy";
import type { PolicyDecision } from "../protocols";
import type { SandboxPolicy } from "../sandbox";
import type { Skill } from "../skills";
import type { ApprovalGate } from "../ports/approval";
import type { CredentialSource } from "../ports/credentials";
import type { FileSystem } from "../ports/fs";
import type { ModelCatalog, ModelProvider } from "../ports/model";
import type { CommandRunner, ShellKind } from "../ports/runner";
import type { SessionStore } from "../ports/session";
import type { ToolEntry } from "../tools/index";
import type { OutputStore } from "../tools/output-cap";
import type { VerificationLedger } from "../verify/types.ts";

export type AbsolutePath = string & { readonly __absolute: unique symbol };

export function absolutePath(value: string): AbsolutePath {
  if (value.trim() === "") throw new Error("path must not be empty");
  const absolute =
    value.startsWith("/") ||
    value.startsWith("\\") ||
    /^[A-Za-z]:[\\/]/.test(value);
  if (!absolute) throw new Error(`path must be absolute: ${value}`);
  return value as AbsolutePath; // typed-ok: branded path after the absolute checks above
}

export type AccountId = string & { readonly __account: unique symbol };

export type StopReason =
  | "end_turn"
  | "turn_limit"
  | "context_limit"
  | "token_limit"
  | "cost_limit"
  | "failure_limit";

export type Usage = { inputTokens: number; outputTokens: number };

/** Why a usage event was emitted. */
export type UsagePurpose = "turn" | "compaction";

export type ToolResult =
  | { ok: true; output: string }
  | { ok: false; error: string }
  | { ok: false; unavailable: string; error: string };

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
  /** Per-agent capability grants. Absent means no capability gate. */
  capabilities?: CapabilityRegistry;
  /** Optional sandbox policy for file and process access. */
  sandbox?: SandboxPolicy;
  /** Session world model; when present, edits require a fresh read receipt. */
  worldModel?: WorldModel;
  /** Policy gate evaluated before every tool run. Absent means no gate. */
  pep?: PolicyEnforcementPoint;
  /** Mode every action is evaluated in. Defaults to `apply`. */
  policyMode?: PolicyDecision["mode"];
  /**
   * Store holding the full text behind capped tool results. Absent means
   * dispatch leaves successful outputs uncapped.
   */
  outputStore?: OutputStore;
  /**
   * Char budget for successful output when outputStore is present.
   * Defaults to DEFAULT_MAX_TOOL_OUTPUT_CHARS in tools/output-cap.
   */
  maxToolOutputChars?: number;
};

/** The capabilities `createAgent` requires. The host supplies all of them. */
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
  /** Shell syntax the instructions and tools use. */
  shellKind: ShellKind;
  /** Tools advertised to the model and dispatched on each turn. */
  tools: readonly ToolEntry[];
  /** Per-agent capability grants. Absent means no capability gate. */
  capabilities?: CapabilityRegistry;
  /** Optional sandbox policy applied to tools and the process runner. */
  sandbox?: SandboxPolicy;
  /** Optional world model; when present, edits require a fresh read receipt. */
  worldModel?: WorldModel;
  /** Optional policy gate; when present, every tool call must be allowed by it. */
  pep?: PolicyEnforcementPoint;
  /** Mode actions are evaluated in. Defaults to `apply`. */
  policyMode?: PolicyDecision["mode"];
  /** Builds the system instructions for a shell. */
  instructions: (shell: ShellKind) => string;
  /** Optional durable checkpoint store. */
  sessionStore?: SessionStore;
  /**
   * Store holding the full text behind capped tool results. Absent means
   * dispatch leaves successful outputs uncapped.
   */
  outputStore?: OutputStore;
  /**
   * Char budget for successful output when outputStore is present.
   * Defaults to DEFAULT_MAX_TOOL_OUTPUT_CHARS in tools/output-cap.
   */
  maxToolOutputChars?: number;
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
  /** Drop the current stream before a retry replays it. */
  | { type: "assistant_reset" }
  | { type: "tool_call"; call: ToolCallInfo }
  | { type: "tool_result"; call: ToolCallInfo; result: ToolResult }
  | { type: "usage"; usage: Usage; purpose?: UsagePurpose }
  | { type: "compaction"; removed: number }
  | { type: "checkpoint_failed"; error: string }
  | {
      type: "run_complete";
      stopReason: StopReason;
      usage: Usage;
      durationMs: number;
      /**
       * Latency split for the run window. `modelMs` is time inside provider
       * calls. `frameworkMs` is the remainder of `durationMs`.
       */
      latency?: { modelMs: number; frameworkMs: number };
      model: string;
      contextPercent: number;
      costUsd?: number;
    };

/** An acceptance criterion the run must support with tool evidence. */
export type AcceptanceCriterion = {
  readonly id: string;
  readonly type: string;
  readonly subject: string;
  /** A successful result from this tool counts as evidence. */
  readonly tool: string;
};

export type VerificationStatus = "verified" | "refuted" | "unverified";

export type RunOptions = {
  onEvent?: (event: AgentEvent) => void;
  signal?: AbortSignal;
  acceptance?: readonly AcceptanceCriterion[];
  /** Optional structured plan, validated before the first turn. */
  plan?: unknown;
};

export type RunResult = {
  text: string;
  stopReason: StopReason;
  usage: Usage;
  /** Present when acceptance criteria were supplied for the run. */
  verification?: VerificationStatus;
  /**
   * Claims resolved at completion with the evidence and provenance behind
   * them. Present when acceptance criteria were supplied. A host serves
   * `ledger.get` from this.
   */
  verificationLedger?: VerificationLedger;
  /** Spend for the run, present when token prices were configured. */
  costUsd?: number;
};

export type AgentConfig = {
  cwd?: string;
  model?: string;
  reasoning?: { effort?: string; summaries?: boolean };
  extraInstructions?: string;
  /** Enabled skills appended to the system instructions. */
  skills?: readonly Skill[];
  maxTurns?: number;
  /** Stop the run once total tokens (input plus output) pass this budget. */
  maxTokens?: number;
  /** Stop the run once spend passes this budget. Needs `tokenCost`. */
  maxCostUsd?: number;
  /** Per-token prices used for spend accounting, in USD. */
  tokenCost?: { inputUsdPerToken: number; outputUsdPerToken: number };
  /** Stop the run after this many tool failures in a row. */
  maxRepeatedFailures?: number;
  /**
   * Whether the world-model projection enters the prompt. Defaults to "on".
   * "off" is the control arm of the ontology A/B experiment (D-07).
   */
  ontologyMode?: "on" | "off";
  /** Clock for run duration and latency attribution. Defaults to `Date.now`. */
  now?: () => number;
  deps: Deps;
};

export type Tool<A = unknown> = {
  name: string;
  description: string;
  schema: z.ZodType<A>;
  execute(args: A, ctx: ToolContext): Promise<ToolResult>;
};
