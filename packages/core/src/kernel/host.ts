import {
  PROTOCOL_VERSION,
  type SessionEvent,
  type SessionProfile,
  type SessionProtocol,
  type SessionRequest,
  type SessionResponse,
} from "@morse/protocol";
import { createLocalBackend } from "../protocols/local-backend";
import {
  createSessionHandler,
  type SessionHandlerDeps,
} from "../protocols/session-handler";
import { createKernelProcess, type KernelProcess } from "./process";

export type KernelHostTransport = "embed" | "socket" | "http-sse" | "ws";
export type TransportKind = KernelHostTransport;

export type KernelHostInfo = {
  readonly transport: KernelHostTransport;
  readonly protocolVersion: string;
};

export type KernelHostUnsubscribe = () => void;

export interface KernelSessionEndpoint {
  request(request: SessionRequest): Promise<SessionResponse>;
  subscribe(
    fromSeq: number,
    onEvent: (event: SessionEvent) => void,
  ): KernelHostUnsubscribe;
  readonly info: KernelHostInfo;
}

export interface KernelHost {
  start(): Promise<KernelHostInfo>;
  endpointFor(transport: KernelHostTransport): KernelSessionEndpoint;
  /**
   * The shared session handler hosts attach to a transport server.
   * Throws before `start()` resolves and after `stop()`, so a server
   * cannot attach to a host that is not running.
   */
  sessionProtocol(): SessionProtocol;
  stop(): Promise<void>;
}

export class UnsupportedTransportError extends Error {
  readonly transport: KernelHostTransport;

  constructor(transport: KernelHostTransport) {
    super(`transport "${transport}" is not supported by the kernel host yet`);
    this.name = "UnsupportedTransportError";
    this.transport = transport;
  }
}

type RunTurn = (input: {
  sessionId: string;
  text: string;
  signal: AbortSignal;
}) => Promise<void>;

/**
 * Handler deps are forwarded unchanged, so approval, capability, world,
 * ledger, checkpoint, and session seams keep their SessionHandlerDeps
 * meaning. Supply exactly one execution seam: a built KernelProcess or
 * the runTurn the host builds one from.
 */
export type KernelHostDeps = Omit<SessionHandlerDeps, "kernel"> & {
  readonly kernel?: KernelProcess;
  readonly runTurn?: RunTurn;
  readonly profile?: SessionProfile;
  /**
   * Builds the endpoint `endpointFor("socket")` returns. The composing
   * host owns the server and listener behind that endpoint and its
   * teardown. Absent means the socket transport stays unsupported.
   */
  readonly createSocketEndpoint?: () => KernelSessionEndpoint;
  /**
   * Builds the endpoint `endpointFor("http-sse")` returns. The composing
   * host owns the HTTP server and listener behind that endpoint and its
   * teardown. Absent means the http-sse transport stays unsupported.
   */
  readonly createHttpSseEndpoint?: () => KernelSessionEndpoint;
};

export function createKernelHost(deps: KernelHostDeps): KernelHost {
  if (deps.kernel === undefined && deps.runTurn === undefined) {
    throw new TypeError(
      "createKernelHost requires deps.kernel or deps.runTurn.",
    );
  }

  const info: KernelHostInfo = {
    transport: "embed",
    protocolVersion: PROTOCOL_VERSION,
  };
  const subscriptions = new Set<KernelHostUnsubscribe>();
  let built: { kernel: KernelProcess; handler: SessionProtocol } | undefined;
  let started = false;
  let socketEndpoint: KernelSessionEndpoint | undefined;
  let httpSseEndpoint: KernelSessionEndpoint | undefined;

  const ensureBuilt = (): {
    kernel: KernelProcess;
    handler: SessionProtocol;
  } => {
    if (built !== undefined) return built;
    let kernel: KernelProcess;
    if (deps.kernel !== undefined) {
      kernel = deps.kernel;
    } else if (deps.runTurn !== undefined) {
      kernel = createKernelProcess({ runTurn: deps.runTurn });
    } else {
      throw new TypeError(
        "createKernelHost requires deps.kernel or deps.runTurn.",
      );
    }
    const {
      kernel: _kernel,
      runTurn: _runTurn,
      profile: _profile,
      createSocketEndpoint: _createSocketEndpoint,
      createHttpSseEndpoint: _createHttpSseEndpoint,
      ...rest
    } = deps;
    void _kernel;
    void _runTurn;
    void _profile;
    void _createSocketEndpoint;
    void _createHttpSseEndpoint;
    const handler = createSessionHandler({
      ...rest,
      ...(rest.closeSession === undefined && kernel.closeSession !== undefined
        ? {
            closeSession: async (input: { sessionId: string }) => {
              await kernel.closeSession?.(input);
            },
          }
        : {}),
      kernel,
      backend: deps.backend ?? createLocalBackend(),
    });
    built = { kernel, handler };
    return built;
  };

  const requireStarted = (): SessionProtocol => {
    if (!started) throw new Error("kernel host is not started");
    return ensureBuilt().handler;
  };

  const endpoint: KernelSessionEndpoint = {
    info,
    async request(request) {
      return requireStarted().dispatch(request);
    },
    subscribe(fromSeq, onEvent) {
      const handler = requireStarted();
      const iterator = handler.eventsFrom(fromSeq)[Symbol.asyncIterator]();
      let lastSeq = fromSeq;
      let unsubscribed = false;
      const unsubscribe: KernelHostUnsubscribe = () => {
        if (unsubscribed) return;
        unsubscribed = true;
        subscriptions.delete(unsubscribe);
        void iterator.return?.();
      };
      subscriptions.add(unsubscribe);
      const pump = async (): Promise<void> => {
        if (unsubscribed) return;
        let next: IteratorResult<SessionEvent>;
        try {
          next = await iterator.next();
        } catch {
          // A closed iterator ends the subscription.
          subscriptions.delete(unsubscribe);
          return;
        }
        if (next.done || unsubscribed) {
          subscriptions.delete(unsubscribe);
          return;
        }
        if (next.value.seq > lastSeq) {
          lastSeq = next.value.seq;
          try {
            onEvent(next.value);
          } catch {
            // Callback errors end this subscription, not the host.
            subscriptions.delete(unsubscribe);
            return;
          }
        }
        void pump();
      };
      void pump();
      return unsubscribe;
    },
  };

  return {
    async start() {
      if (started) return info;
      const { handler } = ensureBuilt();
      // KernelProcess has no host-wide start. Sessions register through
      // the handler on session.create, which calls kernel.start itself.
      if (deps.profile !== undefined) {
        const result = handler.handshake(deps.profile);
        if (!result.accepted) {
          throw new Error(
            `session handshake rejected (${result.code}): ${result.message}`,
          );
        }
      }
      started = true;
      return info;
    },
    endpointFor(transport) {
      if (transport === "embed") return endpoint;
      if (transport === "socket" && deps.createSocketEndpoint !== undefined) {
        socketEndpoint ??= deps.createSocketEndpoint();
        return socketEndpoint;
      }
      if (
        transport === "http-sse" &&
        deps.createHttpSseEndpoint !== undefined
      ) {
        httpSseEndpoint ??= deps.createHttpSseEndpoint();
        return httpSseEndpoint;
      }
      throw new UnsupportedTransportError(transport);
    },
    sessionProtocol() {
      return requireStarted();
    },
    async stop() {
      if (!started) return;
      started = false;
      for (const unsubscribe of [...subscriptions]) unsubscribe();
      subscriptions.clear();
      await ensureBuilt().kernel.stop();
    },
  };
}
