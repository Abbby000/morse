import type { AccountId } from "../internal/types";

/** A bearer token and the account it belongs to. */
export type Credential = { bearer: string; account: AccountId };

/**
 * A source of bearer tokens. The Codex adapter reads and refreshes a local
 * login file; another host can supply its own credential store.
 */
export interface CredentialSource {
  access(): Promise<Credential>;
  invalidate(): Promise<void>;
}
