import type { AccountId } from "../internal/types";

/** Opaque provider identity supplied by the host. */
export type ProviderId = string & { readonly __providerId: unique symbol };

/** Opaque key identity supplied by the host. */
export type KeyId = string & { readonly __keyId: unique symbol };

/**
 * Routing metadata for a non-Codex backend. A key never appears without its
 * provider, while Codex credentials can leave both fields absent.
 */
export type ProviderRouting =
  | { readonly providerId?: undefined; readonly keyId?: undefined }
  | { readonly providerId: ProviderId; readonly keyId: KeyId };

/** A bearer token and the account it belongs to. */
export type Credential = {
  readonly bearer: string;
  readonly account: AccountId;
} & ProviderRouting;

/**
 * A source of bearer tokens. The Codex adapter reads and refreshes a local
 * login file; another host can supply its own credential store.
 */
export interface CredentialSource {
  access(): Promise<Credential>;
  invalidate(): Promise<void>;
}
