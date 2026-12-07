import { readFile, rename, writeFile } from "node:fs/promises";
import { MorseError } from "@morse/core/errors";
import type { AccountId, CredentialSource } from "@morse/core";

const OAUTH_TOKEN_URL = "https://auth.openai.com/oauth/token";
const OAUTH_CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann";
const EXPIRY_MARGIN_MS = 60_000;

export type TokenSource = CredentialSource;

export type TokenSourceOptions = {
  /**
   * Overrides the OAuth token endpoint. The default is the real one; a test
   * points it at a local server so the refresh grant can be observed without
   * touching the user's live Codex login.
   */
  tokenUrl?: string;
};

type AuthTokens = {
  id_token?: string;
  access_token?: string;
  refresh_token?: string;
  account_id?: string;
};

type AuthFile = {
  auth_mode?: string;
  OPENAI_API_KEY?: string;
  tokens?: AuthTokens;
  last_refresh?: string;
  [key: string]: unknown;
};

type TokenSet = {
  accessToken: string;
  refreshToken: string | null;
  accountId: AccountId;
  expiresAt: number;
};

export function createTokenSource(
  authFile: string,
  options: TokenSourceOptions = {},
): TokenSource {
  const tokenUrl = options.tokenUrl ?? OAUTH_TOKEN_URL;
  let cached: TokenSet | null = null;
  let inflight: Promise<TokenSet> | null = null;

  async function readAuthFile(): Promise<AuthFile> {
    let text: string;
    try {
      text = await readFile(authFile, "utf8");
    } catch {
      throw new MorseError(
        "auth",
        `no Codex login at ${authFile}. Run "codex login" once.`,
      );
    }
    try {
      return JSON.parse(text) as AuthFile; // typed-ok: fields re-checked at each use below
    } catch {
      throw new MorseError(
        "auth",
        `Codex auth file at ${authFile} is not valid JSON.`,
      );
    }
  }

  function accountIdOf(file: AuthFile): AccountId {
    const direct = file.tokens?.account_id;
    if (typeof direct === "string" && direct.length > 0)
      return direct as AccountId; // typed-ok: branded id after the non-empty string check
    const claim = jwtClaim(file.tokens?.id_token ?? "", "chatgpt_account_id");
    if (typeof claim === "string" && claim.length > 0)
      return claim as AccountId; // typed-ok: branded id after the non-empty string check
    throw new MorseError(
      "auth",
      `Codex auth file has no account id. Run "codex login" once.`,
    );
  }

  function tokenSetOf(file: AuthFile): TokenSet {
    const accessToken = file.tokens?.access_token;
    if (typeof accessToken !== "string" || accessToken.length === 0) {
      throw new MorseError(
        "auth",
        `Codex auth file has no access token. Run "codex login" once.`,
      );
    }
    return {
      accessToken,
      refreshToken: file.tokens?.refresh_token ?? null,
      accountId: accountIdOf(file),
      expiresAt: jwtExpiry(accessToken) ?? 0,
    };
  }

  async function writeBackIfRotated(
    usedRefreshToken: string,
    next: TokenSet,
    newRefreshToken: string,
  ): Promise<void> {
    const file = await readAuthFile();
    if (file.tokens?.refresh_token !== usedRefreshToken) return;
    const updated: AuthFile = {
      ...file,
      tokens: {
        ...file.tokens,
        access_token: next.accessToken,
        refresh_token: newRefreshToken,
      },
      last_refresh: new Date().toISOString(),
    };
    const temp = `${authFile}.morse.tmp`;
    await writeFile(temp, `${JSON.stringify(updated, null, 2)}\n`, "utf8");
    await rename(temp, authFile);
  }

  async function refresh(current: TokenSet): Promise<TokenSet> {
    if (!current.refreshToken) {
      throw new MorseError(
        "auth",
        `Codex login expired. Run "codex login" once.`,
      );
    }
    let response: Response;
    try {
      response = await fetch(tokenUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          grant_type: "refresh_token",
          refresh_token: current.refreshToken,
          client_id: OAUTH_CLIENT_ID,
        }),
      });
    } catch (cause) {
      throw new MorseError(
        "network",
        `Codex token refresh failed to reach auth.openai.com: ${String(cause)}`,
      );
    }
    if (!response.ok) {
      throw new MorseError(
        "auth",
        `Codex token refresh failed (${response.status}). Run "codex login" once.`,
      );
    }
    let body: {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    try {
      const parsed: unknown = await response.json();
      if (!isRecord(parsed)) throw new Error("response was not a JSON object");
      body = {
        access_token:
          typeof parsed["access_token"] === "string"
            ? parsed["access_token"]
            : undefined,
        refresh_token:
          typeof parsed["refresh_token"] === "string"
            ? parsed["refresh_token"]
            : undefined,
        expires_in:
          typeof parsed["expires_in"] === "number"
            ? parsed["expires_in"]
            : undefined,
      };
    } catch (cause) {
      throw new MorseError(
        "auth",
        `Codex token refresh returned a malformed response: ${String(cause)}`,
      );
    }
    if (!body.access_token) {
      throw new MorseError(
        "auth",
        `Codex token refresh returned no access token.`,
      );
    }
    const next: TokenSet = {
      accessToken: body.access_token,
      refreshToken: body.refresh_token ?? current.refreshToken,
      accountId: current.accountId,
      expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
    };
    if (body.refresh_token && body.refresh_token !== current.refreshToken) {
      await writeBackIfRotated(current.refreshToken, next, body.refresh_token);
    }
    return next;
  }

  async function current(): Promise<TokenSet> {
    if (cached && cached.expiresAt - Date.now() > EXPIRY_MARGIN_MS)
      return cached;
    if (!inflight) {
      const pending = (async () => {
        const set = tokenSetOf(await readAuthFile());
        const usable = set.expiresAt - Date.now() > EXPIRY_MARGIN_MS;
        const result = usable ? set : await refresh(set);
        cached = result;
        return result;
      })();
      inflight = pending;
      const clear = () => {
        if (inflight === pending) inflight = null;
      };
      pending.then(clear, clear);
      return pending;
    }
    return inflight;
  }

  return {
    async access() {
      const set = await current();
      return { bearer: set.accessToken, account: set.accountId };
    },
    async invalidate() {
      cached = null;
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length < 2 || !parts[1]) return null;
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8"),
    );
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function jwtExpiry(token: string): number | null {
  const exp = decodeJwtPayload(token)?.["exp"];
  return typeof exp === "number" && Number.isFinite(exp) ? exp * 1000 : null;
}

function jwtClaim(token: string, name: string): unknown {
  const payload = decodeJwtPayload(token);
  if (!payload) return undefined;
  const auth = payload["https://api.openai.com/auth"];
  if (isRecord(auth)) {
    return auth[name];
  }
  return payload[name];
}
