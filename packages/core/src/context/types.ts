export type ContextFragment = {
  readonly id: string;
  readonly source: "skill" | "decision" | "repo" | "session";
  readonly text: string;
  readonly priority: number;
};

export type AssembledContext = {
  readonly text: string;
  readonly included: readonly string[];
  readonly dropped: readonly string[];
};
