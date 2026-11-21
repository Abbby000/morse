import type { TokenSource } from "../internal/auth";

/**
 * A source of bearer tokens and the account they belong to. The existing
 * Codex `TokenSource` already has this shape; other hosts wrap their own
 * backends in it.
 */
export type CredentialSource = TokenSource;
