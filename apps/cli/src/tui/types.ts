import type {
  AgentEvent,
  ApprovalRequest,
  ToolCallInfo,
  ToolResult,
  Usage,
} from "@morse/core";
import type { ThemeMode } from "@morse/ui/theme";
import type {
  ConnectModelView,
  ConnectProviderView,
  ConnectView,
} from "../connect/bridge";
import type { SlashParent } from "./command-help";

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
  | {
      id: string;
      kind: "tool_group";
      calls: readonly ToolCallState[];
      ts: number;
    }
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

/** The narrow part of Ink's key object the input core needs. */
export type KeyLike = {
  readonly ctrl?: boolean;
  readonly meta?: boolean;
  readonly shift?: boolean;
  readonly return?: boolean;
  readonly escape?: boolean;
  readonly tab?: boolean;
  readonly backspace?: boolean;
  readonly delete?: boolean;
  readonly leftArrow?: boolean;
  readonly rightArrow?: boolean;
  readonly upArrow?: boolean;
  readonly downArrow?: boolean;
  readonly home?: boolean;
  readonly end?: boolean;
  readonly pageUp?: boolean;
  readonly pageDown?: boolean;
};

export type InputEvent =
  | {
      readonly kind: "key";
      readonly input: string;
      readonly key: KeyLike;
      readonly now: number;
    }
  | { readonly kind: "paste"; readonly text: string; readonly now: number };

export type EditOp =
  | { readonly kind: "insert"; readonly text: string }
  | { readonly kind: "backspace" }
  | { readonly kind: "deleteForward" }
  | { readonly kind: "deleteWordBackward" }
  | { readonly kind: "deleteWordForward" }
  | { readonly kind: "killToEnd" }
  | { readonly kind: "killToStart" }
  | { readonly kind: "moveLeft" }
  | { readonly kind: "moveRight" }
  | { readonly kind: "moveWordLeft" }
  | { readonly kind: "moveWordRight" }
  | { readonly kind: "moveHome" }
  | { readonly kind: "moveEnd" }
  | { readonly kind: "moveBufferStart" }
  | { readonly kind: "moveBufferEnd" };

export type HistoryState =
  | {
      readonly entries: readonly string[];
      readonly draft: string;
      readonly mode: "draft";
    }
  | {
      readonly entries: readonly string[];
      readonly draft: string;
      readonly mode: "recalled";
      readonly index: number;
    };

export type Effect =
  | { readonly kind: "abort" }
  | { readonly kind: "exit" }
  | { readonly kind: "resetAgent" }
  | { readonly kind: "submit"; readonly prompt: string }
  | {
      readonly kind: "resolveApproval";
      readonly id: string;
      readonly choice: ApprovalChoice;
      readonly remember: boolean;
      readonly command: string;
    }
  | { readonly kind: "connectCommand"; readonly text: string }
  | { readonly kind: "resume"; readonly file: string }
  | {
      readonly kind: "connectAddKey";
      readonly provider: string;
      readonly secret: string;
    }
  | { readonly kind: "connectUseModel"; readonly ref: string }
  | {
      readonly kind: "useModel";
      readonly ref: string;
      readonly effort: string | undefined;
    }
  | { readonly kind: "setTheme"; readonly theme: ThemeMode | "auto" };

export type UiIntent =
  | { readonly kind: "edit"; readonly op: EditOp }
  | { readonly kind: "history"; readonly direction: -1 | 1 }
  | { readonly kind: "submit" }
  | { readonly kind: "clear" }
  | { readonly kind: "dismissSlash" }
  | { readonly kind: "toggleReasoning" }
  | { readonly kind: "scroll"; readonly direction: -1 | 1 }
  | { readonly kind: "interrupt" }
  | { readonly kind: "complete" }
  | { readonly kind: "ignore" };

export type ApprovalState = {
  id: string;
  request: ApprovalRequest;
  selected: number;
  choices: readonly ApprovalChoice[];
};

export type ComposerState = {
  text: string;
  cursor: number;
  locked: boolean;
  /** Prompts submitted while a run is active, in FIFO order. */
  queued: readonly string[];
};

export type RunState = {
  phase: RunPhase;
  startedAt: number;
  durationMs?: number;
  activeToolId?: string;
  usage: Usage;
  turns: number;
  contextPercent: number;
};

export type UiState = {
  showReasoning: boolean;
  theme: ThemeMode | "auto";
  lastInterruptAt: number | null;
};

export type SessionMeta = {
  cwd: string;
  model: string;
  effort?: string;
  watch: boolean;
  recordPath?: string;
};

export type ConnectStep =
  | { kind: "provider"; selected: number }
  | { kind: "secret"; providerId: string; value: string }
  | {
      kind: "model";
      providerId: string;
      models: readonly ConnectModelView[];
      selected: number;
    };

export type ConnectOverlay = {
  readonly step: ConnectStep;
  readonly providers: readonly ConnectProviderView[];
  readonly view: ConnectView | null;
  readonly busy: boolean;
  readonly message: string | null;
};

export type SlashState =
  | { readonly kind: "commands"; readonly selected: number }
  | {
      readonly kind: "subcommands";
      readonly parent: SlashParent;
      readonly selected: number;
    }
  | {
      readonly kind: "variants";
      readonly model: string;
      readonly selected: number;
    };

export type SlashCatalog = {
  readonly models: readonly ConnectModelView[];
};

export type AppState = {
  ui: UiState;
  session: SessionMeta;
  run: RunState;
  settled: readonly TranscriptItem[];
  live: readonly TranscriptItem[];
  viewport: { readonly offset: number };
  composer: ComposerState;
  history: HistoryState;
  catalog: SlashCatalog;
  slash: SlashState | null;
  approval: ApprovalState | null;
  connect: ConnectOverlay | null;
  effects: readonly Effect[];
};

export type AgentEventSink = (event: AgentEvent) => void;
