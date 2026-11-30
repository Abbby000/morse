import type { Kernel, KernelEvent, KernelPhase, KernelState } from "./types";

const ALLOWED: Readonly<Record<KernelPhase, readonly KernelPhase[]>> = {
  idle: ["running"],
  running: ["awaiting_tool", "done", "idle"],
  awaiting_tool: ["running", "idle"],
  done: ["running"],
};

export function createKernel(
  initial: KernelState = {
    phase: "idle",
    turns: 0,
    pendingTools: 0,
  },
): Kernel {
  let state = initial;

  const apply = (event: KernelEvent): KernelState => {
    const current = state;
    switch (event.kind) {
      case "start": {
        if (current.phase !== "idle" && current.phase !== "done")
          return current;
        state = { phase: "running", turns: current.turns + 1, pendingTools: 0 };
        return state;
      }
      case "tool_call": {
        if (!ALLOWED[current.phase]?.includes("awaiting_tool")) return current;
        state = {
          ...current,
          phase: "awaiting_tool",
          pendingTools: current.pendingTools + 1,
        };
        return state;
      }
      case "tool_result": {
        if (current.phase !== "awaiting_tool") return current;
        const pendingTools = Math.max(0, current.pendingTools - 1);
        state = {
          ...current,
          phase: pendingTools === 0 ? "running" : "awaiting_tool",
          pendingTools,
        };
        return state;
      }
      case "finish":
      case "cancel": {
        if (current.phase === "idle") return current;
        state = { phase: "done", turns: current.turns, pendingTools: 0 };
        return state;
      }
    }
  };

  return { snapshot: () => state, transition: apply };
}
