import { createKernel } from "./create-kernel";
import type { Kernel } from "./types";

export type KernelProcess = {
  readonly kernel: Kernel;
  sessionIds(): readonly string[];
  start(input: { sessionId: string }): Promise<void>;
  runTurn(input: { sessionId: string; text: string }): Promise<void>;
  /** Abort the in-flight turn for a session, if any. No-op otherwise. */
  interruptTurn(input: { sessionId: string }): Promise<void>;
  stop(): Promise<void>;
};

export function createKernelProcess(deps: {
  runTurn: (input: {
    sessionId: string;
    text: string;
    signal: AbortSignal;
  }) => Promise<void>;
}): KernelProcess {
  const kernel = createKernel();
  const sessions = new Set<string>();
  const running = new Map<string, AbortController>();

  return {
    kernel,
    sessionIds() {
      return Array.from(sessions);
    },
    start: async ({ sessionId }) => {
      sessions.add(sessionId);
    },
    runTurn: async (input) => {
      if (!sessions.has(input.sessionId)) {
        throw new Error(`unknown session "${input.sessionId}"`);
      }
      if (running.has(input.sessionId)) {
        throw new Error(
          `session "${input.sessionId}" already has a turn running`,
        );
      }
      const controller = new AbortController();
      running.set(input.sessionId, controller);
      try {
        await deps.runTurn({ ...input, signal: controller.signal });
      } finally {
        if (running.get(input.sessionId) === controller) {
          running.delete(input.sessionId);
        }
      }
    },
    interruptTurn: async ({ sessionId }) => {
      running.get(sessionId)?.abort();
    },
    stop: async () => {
      for (const controller of running.values()) controller.abort();
      running.clear();
      sessions.clear();
    },
  };
}
