import type { Agent, AgentEvent } from "@morse/core";
import type { ConnectManager, RemoteDeps } from "@morse/connect";

export type ServerOptions = {
  host?: string;
  port?: number;
  cwd?: string;
  authFile?: string;
  baseUrl?: string;
  apiToken?: string;
  sessionDir?: string;
  approve?: (request: { command: string; cwd: string }) => Promise<boolean>;
  connect?: ConnectManager;
};

export type EventSubscriber = {
  readonly send: (event: AgentEvent, seq: number) => void;
  readonly close: () => void;
};

export type BufferedServerEvent = {
  readonly seq: number;
  readonly event: AgentEvent;
};

export type SessionEntry = {
  readonly id: string;
  readonly cwd: string;
  readonly model: string | undefined;
  readonly effort: string | undefined;
  readonly agent: Agent;
  readonly runs: Set<AbortController>;
  readonly subscribers: Set<EventSubscriber>;
  readonly bufferedEvents: BufferedServerEvent[];
};

export type MorseServerHandle = {
  readonly host: string;
  readonly port: number;
  readonly apiToken: string;
  readonly tokenGenerated: boolean;
  readonly ready: Promise<void>;
  readonly stop: () => Promise<void>;
  readonly sessions: Map<string, SessionEntry>;
  readonly handler: (request: Request) => Promise<Response>;
};

export type ServerConfig = {
  readonly host: string;
  readonly port: number;
  readonly root: string;
  readonly apiToken: string;
  readonly tokenGenerated: boolean;
  readonly sessionDir: string | undefined;
  readonly approve: (request: {
    command: string;
    cwd: string;
  }) => Promise<boolean>;
  readonly remote: RemoteDeps;
};

export type DirectoryResult =
  | { readonly ok: true; readonly path: string }
  | { readonly ok: false; readonly error: string };

export type NewSession = {
  readonly cwd: string;
  readonly model: string | undefined;
  readonly effort: string | undefined;
};

export type ServerSessions = {
  readonly sessions: Map<string, SessionEntry>;
  readonly ready: Promise<void>;
  readonly directory: (requested: unknown) => Promise<DirectoryResult>;
  readonly create: (input: NewSession) => Promise<SessionEntry>;
  readonly remove: (id: string) => Promise<void>;
  readonly prune: (id: string, keep: number) => Promise<number>;
};

export type HandlerEnvironment = {
  readonly apiToken: string;
  readonly remote: RemoteDeps;
  readonly ready: Promise<void>;
  readonly sessions: ServerSessions;
};
