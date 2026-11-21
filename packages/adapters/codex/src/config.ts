export const CODEX_BASE_URL = "https://chatgpt.com/backend-api/codex";
export const CLIENT_VERSION = "0.0.0";

/** The login file shared with the Codex CLI. */
export function defaultAuthFile(): string {
  const home = process.env["USERPROFILE"] ?? process.env["HOME"];
  if (!home) throw new Error("no home directory is available");
  return `${home}/.codex/auth.json`;
}
