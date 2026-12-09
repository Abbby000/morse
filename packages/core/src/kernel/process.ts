import { createKernel } from "./create-kernel";
import type { Kernel } from "./types";

export type KernelProcess = {
  readonly kernel: Kernel;
  sessionIds(): readonly string[];
  start(input: { sessionId: string }): Promise<void>;
  runTurn(input: { sessionId: string; text: string }): Promise<void>;
  stop(): Promise<void>;
};

export function createKernelProcess(deps: {
  runTurn: (input: { sessionId: string; text: string }) => Promise<void>;
}): KernelProcess {
  const kernel = createKernel();
  const sessions = new Set<string>();

  return {
    kernel,
    sessionIds() {
      return Array.from(sessions);
    },
    start: async ({ sessionId }) => {
      sessions.add(sessionId);
    },
    runTurn: async (input) => {
      await deps.runTurn(input);
    },
    stop: async () => {
      sessions.clear();
    },
  };
}
