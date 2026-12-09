import type { MorseAgent } from "./agent";
import type {
  SessionEndpoint,
  SessionEvent,
  SessionGrant,
  SessionMethod,
  Unsubscribe,
} from "./endpoint";

export interface OpenSessionOptions {
  readonly cwd: string;
  readonly grants: readonly SessionGrant[];
}

export interface MorseSession {
  readonly sessionId: string;
  readonly cwd: string;
  send(text: string): Promise<void>;
  events(onEvent: (event: SessionEvent) => void): Unsubscribe;
  close(): Promise<void>;
}

export class SessionClosedError extends Error {
  readonly code = "SESSION_CLOSED" as const;

  constructor(sessionId: string) {
    super(`Session ${sessionId} is closed.`);
    this.name = "SessionClosedError";
  }
}

function assertOpenSessionArgs(
  agent: MorseAgent,
  options: OpenSessionOptions,
): void {
  if (agent === null || typeof agent !== "object") {
    throw new TypeError("openSession requires a MorseAgent.");
  }
  if (typeof agent.createEndpoint !== "function") {
    throw new TypeError("openSession agent must provide createEndpoint.");
  }
  if (
    options === null ||
    typeof options !== "object" ||
    typeof options.cwd !== "string" ||
    options.cwd.length === 0
  ) {
    throw new TypeError("openSession requires a non-empty cwd string.");
  }
  if (!Array.isArray(options.grants)) {
    throw new TypeError("openSession requires grants to be an array.");
  }
  for (const grant of options.grants) {
    if (typeof grant !== "string" || grant.length === 0) {
      throw new TypeError(
        "openSession grants must each be a non-empty string.",
      );
    }
  }
}

function parseCreatedSession(result: unknown): {
  readonly sessionId: string;
  readonly seq: number;
} {
  if (typeof result !== "object" || result === null || Array.isArray(result)) {
    throw new TypeError("session.create result must be an object.");
  }
  const record = result as Record<string, unknown>; // typed-ok: object, non-null, and non-array checked above
  const sessionId = record["sessionId"];
  if (typeof sessionId !== "string" || sessionId.length === 0) {
    throw new TypeError("session.create result must carry a sessionId string.");
  }
  // The core session handler returns lastSeq. Older scripted handlers
  // returned seq. Accept lastSeq first, then seq.
  const seq = record["lastSeq"] ?? record["seq"];
  if (typeof seq !== "number") {
    throw new TypeError("session.create result must carry a lastSeq number.");
  }
  return { sessionId, seq };
}

export async function openSession(
  agent: MorseAgent,
  options: OpenSessionOptions,
): Promise<MorseSession> {
  assertOpenSessionArgs(agent, options);

  const cwd = options.cwd;
  const endpoint: SessionEndpoint = await agent.createEndpoint();

  let nextRequestId = 1;
  async function call(
    method: SessionMethod,
    params: Record<string, unknown>,
  ): Promise<unknown> {
    const id = nextRequestId;
    nextRequestId += 1;
    const response = await endpoint.request({
      jsonrpc: "2.0",
      id,
      method,
      params,
    });
    if (response.error !== undefined) {
      throw new Error(
        `${method} failed (${response.error.code}): ${response.error.message}`,
      );
    }
    return response.result;
  }

  const created = parseCreatedSession(
    await call("session.create", {
      cwd,
      grants: [...options.grants],
      tools: agent.tools,
    }),
  );

  const sessionId = created.sessionId;
  let lastSeq = created.seq;
  let closed = false;
  let closePromise: Promise<void> | null = null;
  const active = new Set<Unsubscribe>();

  const session: MorseSession = {
    sessionId,
    cwd,

    async send(text: string): Promise<void> {
      if (closed) {
        throw new SessionClosedError(sessionId);
      }
      if (typeof text !== "string") {
        throw new TypeError("send requires text to be a string.");
      }
      await call("turn.submit", { sessionId, text });
    },

    events(onEvent: (event: SessionEvent) => void): Unsubscribe {
      if (closed) {
        throw new SessionClosedError(sessionId);
      }
      if (typeof onEvent !== "function") {
        throw new TypeError("events requires a callback function.");
      }
      let unsubscribed = false;
      const endpointUnsubscribe = endpoint.subscribe(lastSeq, (event) => {
        if (unsubscribed || closed) {
          return;
        }
        if (event.sessionId !== sessionId) {
          return;
        }
        if (event.seq > lastSeq) {
          lastSeq = event.seq;
        }
        onEvent(event);
      });
      const unsubscribe: Unsubscribe = () => {
        if (unsubscribed) {
          return;
        }
        unsubscribed = true;
        active.delete(unsubscribe);
        endpointUnsubscribe();
      };
      active.add(unsubscribe);
      return unsubscribe;
    },

    close(): Promise<void> {
      if (closePromise !== null) {
        return closePromise;
      }
      closed = true;
      closePromise = (async (): Promise<void> => {
        for (const unsubscribe of [...active]) {
          unsubscribe();
        }
        active.clear();
        await call("session.close", { sessionId });
      })();
      return closePromise;
    },
  };

  return session;
}
