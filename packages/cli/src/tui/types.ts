import type {
  AgentEvent,
  ApprovalRequest,
  ToolCallInfo,
  ToolResult,
  Usage,
} from "@morse/core";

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

export type ToolCallState = {
  id: string;
  info: ToolCallInfo;
  summary: string;
  phase: "running" | "done" | "failed" | "denied";
  startedAt: number;
  result?: ToolResult;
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
  currentAssistantId?: string;
  currentReasoningId?: string;
  usage: Usage;
  turns: number;
};

export type UiState = {
  showReasoning: boolean;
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
  transcript: TranscriptItem[];
  composer: ComposerState;
  approval: ApprovalState | null;
};

export type AgentEventSink = (event: AgentEvent) => void;
