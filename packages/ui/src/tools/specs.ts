export type ToolIntent =
  "read" | "list" | "search" | "edit" | "write" | "execute" | "other";

export type ToolPresentation = "quiet" | "detail";

export type ToolSpec = {
  readonly intent: ToolIntent;
  readonly presentation: ToolPresentation;
  readonly present: string;
  readonly past: string;
  readonly noun: readonly [singular: string, plural: string];
};

export const TOOL_SPECS: Readonly<Record<ToolIntent, ToolSpec>> = Object.freeze(
  {
    read: {
      intent: "read",
      presentation: "quiet",
      present: "Reading",
      past: "Read",
      noun: ["file", "files"],
    },
    list: {
      intent: "list",
      presentation: "quiet",
      present: "Listing",
      past: "Listed",
      noun: ["folder", "folders"],
    },
    search: {
      intent: "search",
      presentation: "detail",
      present: "Searching",
      past: "Searched",
      noun: ["pattern", "patterns"],
    },
    edit: {
      intent: "edit",
      presentation: "detail",
      present: "Editing",
      past: "Edited",
      noun: ["file", "files"],
    },
    write: {
      intent: "write",
      presentation: "detail",
      present: "Writing",
      past: "Wrote",
      noun: ["file", "files"],
    },
    execute: {
      intent: "execute",
      presentation: "detail",
      present: "Running",
      past: "Ran",
      noun: ["command", "commands"],
    },
    other: {
      intent: "other",
      presentation: "detail",
      present: "Running",
      past: "Ran",
      noun: ["tool", "tools"],
    },
  },
);

const TOOL_INTENTS: Record<string, ToolIntent> = {
  read: "read",
  list: "list",
  ls: "list",
  search: "search",
  grep: "search",
  glob: "search",
  rg: "search",
  fd: "search",
  edit: "edit",
  patch: "edit",
  apply_patch: "edit",
  write: "write",
  create: "write",
  bash: "execute",
  shell: "execute",
  exec: "execute",
};

/** The intent a canonical tool name maps to. Unknown names are their own intent. */
export function classifyTool(name: string): ToolSpec {
  const intent = TOOL_INTENTS[name.toLowerCase()] ?? "other";
  return TOOL_SPECS[intent];
}

/** Kept for callers that ask for a kind rather than the full spec. */
export function toolGroupKind(name: string): ToolIntent {
  return classifyTool(name).intent;
}
