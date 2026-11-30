import { expect, test } from "bun:test";
import {
  access as fileExists,
  mkdtemp,
  readFile,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MorseError, absolutePath } from "@morse/core";
import { createTokenSource, jwtExpiry } from "./auth";

/**
 * SAFETY: every test in this file works inside its own temp directory under
 * the system temp folder. The real Codex login at %USERPROFILE%\.codex\auth.json
 * is never read and never written. Nothing here resolves a path from the home
 * directory, and the token endpoint is always a local fake server.
 */

const CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann";

function tokenWith(payload: string): string {
  const encode = (text: string): string =>
    Buffer.from(text).toString("base64url");
  return `${encode("{}")}.${encode(payload)}.signature`;
}

test("jwtExpiry rejects malformed and non-finite claims", () => {
  expect(jwtExpiry(tokenWith('{"exp":1700000000}'))).toBe(1700000000000);
  expect(jwtExpiry(tokenWith('{"exp":"later"}'))).toBeNull();
  expect(jwtExpiry(tokenWith('{"exp":1e999}'))).toBeNull();
  expect(jwtExpiry("not-a-jwt")).toBeNull();
});
const TEMP_SUFFIX = ".morse.tmp";

function jwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: "none" })).toString(
    "base64url",
  );
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.signature`;
}

function tokenExpiringIn(seconds: number): string {
  return jwt({ exp: Math.floor(Date.now() / 1000) + seconds });
}

async function tempDir(): Promise<string> {
  return await mkdtemp(join(tmpdir(), "morse-auth-"));
}

async function writeAuthFile(dir: string, contents: string): Promise<string> {
  const file = join(dir, "auth.json");
  await writeFile(file, contents, "utf8");
  return file;
}

async function readJson(file: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
}

async function captureError(run: () => Promise<unknown>): Promise<MorseError> {
  try {
    await run();
  } catch (cause) {
    expect(cause).toBeInstanceOf(MorseError);
    return cause as MorseError;
  }
  throw new Error("expected the call to fail, but it succeeded");
}

test("a valid, unexpired token is used without any network call", async () => {
  const dir = await tempDir();
  const access = tokenExpiringIn(3600);
  const file = await writeAuthFile(
    dir,
    JSON.stringify({
      auth_mode: "chatgpt",
      tokens: {
        access_token: access,
        refresh_token: "refresh-1",
        account_id: "acct_1",
      },
    }),
  );

  let hits = 0;
  const server = Bun.serve({
    port: 0,
    fetch() {
      hits += 1;
      return new Response("should never be called", { status: 500 });
    },
  });

  try {
    const source = createTokenSource(absolutePath(file as any), {
      tokenUrl: `http://localhost:${server.port}/oauth/token`,
    });
    const token = await source.access();

    expect(token.bearer).toBe(access);
    expect(token.account as unknown as string).toBe("acct_1");
    expect(hits).toBe(0);
  } finally {
    server.stop(true);
  }
});

test("an expired token triggers a refresh grant with the right body, and the new token is returned", async () => {
  const dir = await tempDir();
  const file = await writeAuthFile(
    dir,
    JSON.stringify({
      auth_mode: "chatgpt",
      tokens: {
        access_token: tokenExpiringIn(-10),
        refresh_token: "refresh-1",
        account_id: "acct_1",
      },
    }),
  );

  const bodies: string[] = [];
  const methods: string[] = [];
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      methods.push(request.method);
      bodies.push(await request.text());
      return Response.json({
        access_token: "fresh-access",
        expires_in: 3600,
      });
    },
  });

  try {
    const source = createTokenSource(absolutePath(file as any), {
      tokenUrl: `http://localhost:${server.port}/oauth/token`,
    });
    const token = await source.access();

    expect(bodies.length).toBe(1);
    expect(methods[0]).toBe("POST");
    const body = JSON.parse(bodies[0] ?? "{}") as Record<string, unknown>;
    expect(body["grant_type"]).toBe("refresh_token");
    expect(body["refresh_token"]).toBe("refresh-1");
    expect(body["client_id"]).toBe(CLIENT_ID);

    expect(token.bearer).toBe("fresh-access");
    expect(token.account as unknown as string).toBe("acct_1");
  } finally {
    server.stop(true);
  }
});

test("a rotated refresh token is written back, atomically, keeping every other key", async () => {
  const dir = await tempDir();
  const file = await writeAuthFile(
    dir,
    JSON.stringify({
      auth_mode: "chatgpt",
      OPENAI_API_KEY: "sk-keep-me",
      tokens: {
        id_token: "id-token-1",
        access_token: tokenExpiringIn(-10),
        refresh_token: "refresh-1",
        account_id: "acct_1",
      },
      last_refresh: "2020-01-01T00:00:00.000Z",
      extra_key: { nested: true },
    }),
  );

  const server = Bun.serve({
    port: 0,
    fetch() {
      return Response.json({
        access_token: "new-access",
        refresh_token: "refresh-2",
        expires_in: 3600,
      });
    },
  });

  try {
    const source = createTokenSource(absolutePath(file as any), {
      tokenUrl: `http://localhost:${server.port}/oauth/token`,
    });
    const token = await source.access();
    expect(token.bearer).toBe("new-access");

    const written = await readJson(file);
    expect(written["auth_mode"]).toBe("chatgpt");
    expect(written["OPENAI_API_KEY"]).toBe("sk-keep-me");
    expect(written["extra_key"]).toEqual({ nested: true });
    expect(typeof written["last_refresh"]).toBe("string");

    const tokens = written["tokens"] as Record<string, unknown>;
    expect(tokens["access_token"]).toBe("new-access");
    expect(tokens["refresh_token"]).toBe("refresh-2");
    expect(tokens["id_token"]).toBe("id-token-1");
    expect(tokens["account_id"]).toBe("acct_1");

    // The write went through a temp file and a rename, so no temp file is left.
    await expect(fileExists(`${file}${TEMP_SUFFIX}`)).rejects.toThrow();
  } finally {
    server.stop(true);
  }
});

test("a refresh response without a new refresh token writes nothing", async () => {
  const dir = await tempDir();
  const original = JSON.stringify({
    auth_mode: "chatgpt",
    tokens: {
      access_token: tokenExpiringIn(-10),
      refresh_token: "refresh-1",
      account_id: "acct_1",
    },
  });
  const file = await writeAuthFile(dir, original);

  const server = Bun.serve({
    port: 0,
    fetch() {
      return Response.json({
        access_token: "new-access",
        expires_in: 3600,
      });
    },
  });

  try {
    const source = createTokenSource(absolutePath(file as any), {
      tokenUrl: `http://localhost:${server.port}/oauth/token`,
    });
    const token = await source.access();
    expect(token.bearer).toBe("new-access");

    // Byte-for-byte unchanged: the file was not rewritten at all.
    expect(await readFile(file, "utf8")).toBe(original);
    await expect(fileExists(`${file}${TEMP_SUFFIX}`)).rejects.toThrow();
  } finally {
    server.stop(true);
  }
});

test("the write back is skipped when the file on disk holds a different refresh token", async () => {
  const dir = await tempDir();
  const file = await writeAuthFile(
    dir,
    JSON.stringify({
      auth_mode: "chatgpt",
      tokens: {
        access_token: tokenExpiringIn(-10),
        refresh_token: "refresh-1",
        account_id: "acct_1",
      },
    }),
  );

  // The fake token endpoint rewrites the file first, the way a concurrent
  // Codex CLI refresh would, so the compare-and-swap must refuse the write.
  const server = Bun.serve({
    port: 0,
    async fetch() {
      await writeFile(
        file,
        JSON.stringify({
          auth_mode: "chatgpt",
          tokens: {
            access_token: "cli-access",
            refresh_token: "cli-refresh",
            account_id: "acct_1",
          },
        }),
        "utf8",
      );
      return Response.json({
        access_token: "morse-access",
        refresh_token: "morse-refresh",
        expires_in: 3600,
      });
    },
  });

  try {
    const source = createTokenSource(absolutePath(file as any), {
      tokenUrl: `http://localhost:${server.port}/oauth/token`,
    });
    await source.access();

    const written = await readJson(file);
    const tokens = written["tokens"] as Record<string, unknown>;
    expect(tokens["refresh_token"]).toBe("cli-refresh");
    expect(tokens["access_token"]).toBe("cli-access");
    await expect(fileExists(`${file}${TEMP_SUFFIX}`)).rejects.toThrow();
  } finally {
    server.stop(true);
  }
});

test("a missing auth file raises an auth error, not a crash", async () => {
  const dir = await tempDir();
  const file = join(dir, "auth.json");

  const error = await captureError(() =>
    createTokenSource(absolutePath(file as any)).access(),
  );
  expect(error.kind).toBe("auth");
  expect(error.message).toContain("codex login");
});

test("a malformed auth file raises an auth error, not a crash", async () => {
  const dir = await tempDir();
  const file = await writeAuthFile(dir, "{ this is not json");

  const error = await captureError(() =>
    createTokenSource(absolutePath(file as any)).access(),
  );
  expect(error.kind).toBe("auth");
  expect(error.message).toContain("not valid JSON");
});

test("an auth file without an access token raises an auth error", async () => {
  const dir = await tempDir();
  const file = await writeAuthFile(
    dir,
    JSON.stringify({
      auth_mode: "chatgpt",
      tokens: { refresh_token: "refresh-1", account_id: "acct_1" },
    }),
  );

  const error = await captureError(() =>
    createTokenSource(absolutePath(file as any)).access(),
  );
  expect(error.kind).toBe("auth");
  expect(error.message).toContain("no access token");
});

test("two concurrent access calls trigger exactly one refresh", async () => {
  const dir = await tempDir();
  const file = await writeAuthFile(
    dir,
    JSON.stringify({
      auth_mode: "chatgpt",
      tokens: {
        access_token: tokenExpiringIn(-10),
        refresh_token: "refresh-1",
        account_id: "acct_1",
      },
    }),
  );

  let hits = 0;
  const server = Bun.serve({
    port: 0,
    async fetch() {
      hits += 1;
      await Bun.sleep(20);
      return Response.json({
        access_token: "fresh-access",
        expires_in: 3600,
      });
    },
  });

  try {
    const source = createTokenSource(absolutePath(file as any), {
      tokenUrl: `http://localhost:${server.port}/oauth/token`,
    });
    const [first, second] = await Promise.all([
      source.access(),
      source.access(),
    ]);

    expect(hits).toBe(1);
    expect(first.bearer).toBe("fresh-access");
    expect(second.bearer).toBe("fresh-access");
  } finally {
    server.stop(true);
  }
});

test("a refresh endpoint that answers with a non-JSON body raises an auth error", async () => {
  const dir = await tempDir();
  const file = await writeAuthFile(
    dir,
    JSON.stringify({
      auth_mode: "chatgpt",
      tokens: {
        access_token: tokenExpiringIn(-10),
        refresh_token: "refresh-1",
        account_id: "acct_1",
      },
    }),
  );

  const server = Bun.serve({
    port: 0,
    fetch() {
      return new Response("<html>not json</html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      });
    },
  });

  try {
    const source = createTokenSource(absolutePath(file as any), {
      tokenUrl: `http://localhost:${server.port}/oauth/token`,
    });
    const error = await captureError(() => source.access());
    expect(error.kind).toBe("auth");
  } finally {
    server.stop(true);
  }
});
