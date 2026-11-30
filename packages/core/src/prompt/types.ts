export type PromptSection = {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly priority: number;
};

export type SystemPromptInput = {
  readonly base: string;
  readonly shellNote: string;
  readonly sections: readonly PromptSection[];
};
