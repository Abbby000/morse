import type {
  AgentEvent,
  ApprovalRequest,
  ToolCallInfo,
  ToolResult,
  Usage,
} from "@morse/core";
import type { ThemeMode } from "@morse/ui";

export type RunPhase =
  | "idle"
  | "thinking"
  | "streaming"
  | "tool_running"
  | "awaiting_approval"
  | "compacting"
  | "completed"
  | "error"
  | "cancelled";

/** A live call, and a call inside a settled group. */
export type ToolCallState = {
  id: string;
  info: ToolCallInfo;
  summary: string;
  phase: "running" | "done" | "failed" | "denied";
  startedAt: number;
  finishedAt?: number;
  result?: ToolResult;
};

export type TranscriptItem =
  | { id: string; kind: "user"; text: string; ts: number }
  | {
      id: string;
      kind: "assistant";
      text: string;
      streaming: boolean;
      ts: number;
    }
  | {
      id: string;
      kind: "reasoning";
      text: string;
      streaming: boolean;
      ts: number;
    }
  | { id: string; kind: "tool"; call: ToolCallState; ts: number }
  | { id: string; kind: "tool_group"; calls: ToolCallState[]; ts: number }
  | {
      id: string;
      kind: "system";
      variant: "info" | "warn" | "error" | "compaction" | "reload";
      text: string;
      ts: number;
    }
  | {
      id: string;
      kind: "run_summary";
      stopReason: string;
      usage: Usage;
      durationMs: number;
      model: string;
      contextPercent: number;
      turns: number;
      ts: number;
    };

export type ApprovalChoice = "allow_once" | "allow_session" | "deny";

export type ApprovalState = {
  id: string;
  request: ApprovalRequest;
  selected: number;
  choices: ApprovalChoice[];
};

export type ComposerState = {
  text: string;
  cursor: number;
  locked: boolean;
  placeholder: string;
};

export type RunState = {
  phase: RunPhase;
  startedAt: number;
  activeToolId?: string;
  usage: Usage;
  turns: number;
  /** Context consumed by the conversation, as a percent of the budget. */
  contextPercent: number;
};

export type UiState = {
  showReasoning: boolean;
  theme: ThemeMode | "auto";
};

export type SessionMeta = {
  cwd: string;
  model: string;
  effort?: string;
  watch: boolean;
  recordPath?: string;
};

export type AppState = {
  ui: UiState;
  session: SessionMeta;
  run: RunState;
  /**
   * Items that will never change again. They are rendered once by Ink's
   * `Static` and stay in the terminal's scrollback.
   */
  settled: TranscriptItem[];
  /**
   * Items for the run in flight. They are redrawn each frame, then settled into
   * the transcript when the run ends, where contiguous tool calls collapse into
   * one group.
   */
  live: TranscriptItem[];
  composer: ComposerState;
  approval: ApprovalState | null;
};

export type AgentEventSink = (event: AgentEvent) => void;
