export type ToolResultView =
  | { readonly ok: true; readonly output: string }
  | { readonly ok: false; readonly error: string };

/** The shape a call needs to be presented. Core's call type satisfies it. */
export type ToolCallView = {
  readonly info: {
    readonly name: string;
    readonly args: Record<string, unknown>;
  };
  readonly phase: "running" | "done" | "failed" | "denied";
  readonly summary: string;
  readonly result?: ToolResultView | undefined;
};
