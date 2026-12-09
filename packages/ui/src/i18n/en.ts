/**
 * The English message catalog for strings shared across surfaces.
 *
 * Keys name the shared job, not the wording. A surface reads a message
 * by key, so a later locale only has to fill the same record. Approval
 * wording matches the labels the TUI approval view already draws.
 */

const catalog = {
  loading: "Loading...",
  reconnecting: "Reconnecting...",
  approvalPrompt: "Allow command?",
  approvalAllowOnce: "allow once",
  approvalAllowOnceConsequence: "run this command now",
  approvalAllowSession: "allow for session",
  approvalAllowSessionConsequence: "remember this command",
  approvalDeny: "deny",
  approvalDenyConsequence: "stop this tool call",
  unknownEvent: "Unknown event",
} as const;

export type MessageKey = keyof typeof catalog;

/** A complete message catalog. Every key of the English catalog is required. */
export type MessageCatalog = Readonly<Record<MessageKey, string>>;

export const enMessages: MessageCatalog = Object.freeze(catalog);
