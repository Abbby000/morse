import type { ApprovalChoice } from "./types";

export const APPROVAL_LABEL: Record<
  ApprovalChoice,
  {
    readonly label: string;
    readonly consequence: string;
    readonly digit: number;
  }
> = {
  allow_once: {
    label: "allow once",
    consequence: "run this command now",
    digit: 1,
  },
  allow_session: {
    label: "allow for session",
    consequence: "remember this command",
    digit: 2,
  },
  deny: {
    label: "deny",
    consequence: "stop this tool call",
    digit: 3,
  },
};

export const APPROVAL_ORDER: readonly ApprovalChoice[] = (
  Object.keys(APPROVAL_LABEL) as ApprovalChoice[]
).sort((a, b) => APPROVAL_LABEL[a].digit - APPROVAL_LABEL[b].digit);

const DIGITS = APPROVAL_ORDER.map((choice) => APPROVAL_LABEL[choice].digit);

export const APPROVAL_HINT = `${Math.min(...DIGITS)}-${Math.max(...DIGITS)} pick · arrows select · enter confirm · esc deny`;

export const KEYS_HINT =
  "enter send · alt+enter newline · tab complete · esc dismiss · " +
  "ctrl+c stop · ctrl+r reasoning · ctrl+t tools · ctrl+p/n history · " +
  "pgup pgdn scroll";
