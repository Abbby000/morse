import { expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  AccountId,
  CredentialSource,
  KeyId,
  ModelProvider,
  ProviderId,
} from "@morse/core";
import { createAgent } from "./agent";
import { MODEL_INFO, testDeps } from "./agent-support.test";
import { MorseError } from "./errors";

test("two agents keep their providers and credentials separate", async () => {
  const workspaceA = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const workspaceB = await mkdtemp(join(tmpdir(), "morse-loop-"));

  type Seen = { bearer: string; account: string; prompt: string };

  function fakeProvider(text: string, seen: Seen[]): ModelProvider {
    return {
      streamTurn: async (request) => {
        const first = request.history[0];
        seen.push({
          bearer: request.bearer,
          account: request.account,
          prompt: first && "text" in first ? first.text : "",
        });
        request.onDelta({ kind: "text", text });
        return {
          text,
          calls: [],
          continuation: [],
          usage: { inputTokens: 1, outputTokens: 1 },
        };
      },
    };
  }

  function fakeCredentials(bearer: string, account: string): CredentialSource {
    return {
      access: async () => ({ bearer, account: account as AccountId }),
      invalidate: async () => {},
    };
  }

  const seenA: Seen[] = [];
  const seenB: Seen[] = [];
  const catalog = { list: async () => [MODEL_INFO] };
  const agentA = createAgent({
    cwd: workspaceA,
    reasoning: { effort: "low" },
    deps: testDeps(join(workspaceA, "auth.json"), "http://localhost:1", {
      model: fakeProvider("answer from A", seenA),
      credentials: fakeCredentials("bearer-a", "acct-a"),
      models: catalog,
    }),
  });
  const agentB = createAgent({
    cwd: workspaceB,
    reasoning: { effort: "low" },
    deps: testDeps(join(workspaceB, "auth.json"), "http://localhost:1", {
      model: fakeProvider("answer from B", seenB),
      credentials: fakeCredentials("bearer-b", "acct-b"),
      models: catalog,
    }),
  });

  const [resultA, resultB] = await Promise.all([
    agentA.run("prompt A"),
    agentB.run("prompt B"),
  ]);

  expect(resultA?.text).toBe("answer from A");
  expect(resultB?.text).toBe("answer from B");
  expect(seenA).toEqual([
    { bearer: "bearer-a", account: "acct-a", prompt: "prompt A" },
  ]);
  expect(seenB).toEqual([
    { bearer: "bearer-b", account: "acct-b", prompt: "prompt B" },
  ]);
});

test("routing metadata reaches the model on the first turn", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const seen: Array<{ bearer: string; provider?: string; key?: string }> = [];
  const model: ModelProvider = {
    async streamTurn(request) {
      seen.push({
        bearer: request.bearer,
        provider:
          request.providerId === undefined
            ? undefined
            : String(request.providerId),
        key: request.keyId === undefined ? undefined : String(request.keyId),
      });
      request.onDelta({ kind: "text", text: "routed" });
      return {
        text: "routed",
        calls: [],
        continuation: [],
        usage: { inputTokens: 1, outputTokens: 1 },
      };
    },
  };
  const credentials: CredentialSource = {
    access: async () => ({
      bearer: "sk-connect",
      account: "acct-connect" as AccountId,
      providerId: "openai" as ProviderId,
      keyId: "key_a" as KeyId,
    }),
    invalidate: async () => {},
  };

  const agent = createAgent({
    cwd: workspace,
    deps: testDeps(join(workspace, "auth.json"), "http://localhost:1", {
      model,
      credentials,
      models: { list: async () => [MODEL_INFO] },
    }),
  });

  const result = await agent.run("hello");
  expect(result.text).toBe("routed");
  expect(seen).toEqual([
    { bearer: "sk-connect", provider: "openai", key: "key_a" },
  ]);
});

test("an auth retry keeps the replacement key's routing metadata", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const seen: string[] = [];
  let invalidations = 0;
  let accessCount = 0;
  const model: ModelProvider = {
    async streamTurn(request) {
      seen.push(`${String(request.providerId)}:${String(request.keyId)}`);
      if (seen.length === 1) throw new MorseError("auth", "key expired");
      request.onDelta({ kind: "text", text: "after failover" });
      return {
        text: "after failover",
        calls: [],
        continuation: [],
        usage: { inputTokens: 1, outputTokens: 1 },
      };
    },
  };
  const credentials: CredentialSource = {
    access: async () => {
      accessCount += 1;
      const stale = accessCount === 1;
      return {
        bearer: stale ? "stale" : "fresh",
        account: "acct-connect" as AccountId,
        providerId: "openai" as ProviderId,
        keyId: (stale ? "key_a" : "key_b") as KeyId,
      };
    },
    invalidate: async () => {
      invalidations += 1;
    },
  };

  const agent = createAgent({
    cwd: workspace,
    deps: testDeps(join(workspace, "auth.json"), "http://localhost:1", {
      model,
      credentials,
      models: { list: async () => [MODEL_INFO] },
    }),
  });

  const result = await agent.run("hello");
  expect(result.text).toBe("after failover");
  expect(invalidations).toBe(1);
  expect(seen).toEqual(["openai:key_a", "openai:key_b"]);
});
