import { createKernel } from "./create-kernel";
import type { Kernel } from "./types";

export type KernelProcess = {
  readonly kernel: Kernel;
  sessionIds(): readonly string[];
  start(input: { sessionId: string }): Promise<void>;
  runTurn(input: { sessionId: string; text: string }): Promise<void>;
  /** Abort the in-flight turn for a session, if any. No-op otherwise. */
  interruptTurn(input: { sessionId: string }): Promise<void>;
  /** Close one session and abort its in-flight turn, if any. No-op for unknown ids. */
  closeSession?(input: { sessionId: string }): Promise<void>;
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
      // The kernel machine is process-global (one Kernel per process):
      // phase reflects turn activity overall, not per session. Tool
      // transitions stay with the agent loop, which sees tool calls.
      kernel.transition({ kind: "start" });
      try {
        await deps.runTurn({ ...input, signal: controller.signal });
        kernel.transition({ kind: "finish" });
      } catch (error) {
        kernel.transition({
          kind: controller.signal.aborted ? "cancel" : "finish",
        });
        throw error;
      } finally {
        if (running.get(input.sessionId) === controller) {
          running.delete(input.sessionId);
        }
      }
    },
    interruptTurn: async ({ sessionId }) => {
      running.get(sessionId)?.abort();
    },
    closeSession: async ({ sessionId }) => {
      running.get(sessionId)?.abort();
      running.delete(sessionId);
      sessions.delete(sessionId);
    },
    stop: async () => {
      for (const controller of running.values()) controller.abort();
      running.clear();
      sessions.clear();
    },
  };
}
