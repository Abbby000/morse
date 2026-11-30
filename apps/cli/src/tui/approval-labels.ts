import type { ApprovalChoice } from "./types";

export const APPROVAL_ORDER: readonly ApprovalChoice[] = [
  "allow_once",
  "allow_session",
  "deny",
];

export const APPROVAL_LABEL: Record<
  ApprovalChoice,
  { readonly label: string; readonly consequence: string }
> = {
  allow_once: {
    label: "allow once",
    consequence: "run this command now",
  },
  allow_session: {
    label: "allow for session",
    consequence: "remember this command",
  },
  deny: {
    label: "deny",
    consequence: "stop this tool call",
  },
};

export const APPROVAL_HINT =
  "1-3 pick · arrows select · enter confirm · esc deny";
