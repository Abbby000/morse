export type KernelPhase = "idle" | "running" | "awaiting_tool" | "done";

export type KernelEvent =
  | { readonly kind: "start" }
  | { readonly kind: "tool_call" }
  | { readonly kind: "tool_result" }
  | { readonly kind: "finish" }
  | { readonly kind: "cancel" };

export type KernelState = {
  readonly phase: KernelPhase;
  readonly turns: number;
  readonly pendingTools: number;
};

export type Kernel = {
  readonly snapshot: () => KernelState;
  readonly transition: (event: KernelEvent) => KernelState;
};
