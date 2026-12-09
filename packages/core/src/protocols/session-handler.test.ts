import { describe, expect, test } from "bun:test";
import {
  capabilityId,
  createCapabilityRegistry,
  type CapabilityGrant,
} from "../capabilities";
import { createWorldModel, fileEntityId } from "@morse/ontology";
import { createApprovalResponder } from "./approval-responder";
import type { SessionCheckpoint, SessionStore } from "../ports/session";

function fakeStore(checkpoints: SessionCheckpoint[]): SessionStore {
  const byId = new Map(checkpoints.map((c) => [c.id, c]));
  return {
    save: async (cp) => {
      byId.set(cp.id, cp);
      return { id: cp.id, createdAt: cp.createdAt };
    },
    load: async (id) => (id === undefined ? null : (byId.get(id) ?? null)),
    list: async () =>
      [...byId.values()].map((c) => ({ id: c.id, createdAt: c.createdAt })),
  };
}
import { createLocalBackend } from "./local-backend";
import {
  createSessionHandler,
  SESSION_ERROR_CODES,
  type SessionHandlerDeps,
  type SessionKernelLike,
} from "./session-handler";
import {
  PROTOCOL_VERSION,
  SESSION_METHODS,
  type SessionEvent,
  type SessionRequest,
} from "@morse/protocol";

function fakeKernel(overrides: Partial<SessionKernelLike> = {}): {
  kernel: SessionKernelLike;
  started: string[];
  turns: { sessionId: string; text: string }[];
} {
  const started: string[] = [];
  const turns: { sessionId: string; text: string }[] = [];
  const ids = new Set<string>();
  const kernel: SessionKernelLike = {
    sessionIds: () => [...ids],
    start: async ({ sessionId }) => {
      ids.add(sessionId);
      started.push(sessionId);
    },
    runTurn: async (input) => {
      turns.push(input);
    },
    ...overrides,
  };
  return { kernel, started, turns };
}

function makeHandler(extra: Partial<SessionHandlerDeps> = {}) {
  const fake = fakeKernel();
  const handler = createSessionHandler({
    backend: createLocalBackend(),
    kernel: fake.kernel,
    createSessionId: () => "generated-1",
    now: () => "2026-12-09T00:00:00.000Z",
    ...extra,
  });
  return { handler, ...fake };
}

const req = (
  method: SessionRequest["method"],
  params?: Record<string, unknown>,
  id: string | number = 1,
): SessionRequest => ({ jsonrpc: "2.0", method, params, id });

async function take(
  stream: AsyncIterable<SessionEvent>,
  count: number,
): Promise<SessionEvent[]> {
  const seen: SessionEvent[] = [];
  for await (const event of stream) {
    seen.push(event);
    if (seen.length >= count) break;
  }
  return seen;
}

describe("createSessionHandler", () => {
  test("version and handshake delegate to the protocol negotiation", () => {
    const { handler } = makeHandler();
    expect(handler.version).toBe(PROTOCOL_VERSION);
    const accepted = handler.handshake({
      protocolVersion: PROTOCOL_VERSION,
      approve: "sync",
      policyCeiling: "apply",
    });
    expect(accepted.accepted).toBe(true);
    const rejected = handler.handshake({
      protocolVersion: "99.0.0",
      approve: "sync",
      policyCeiling: "apply",
    });
    expect(rejected.accepted).toBe(false);
  });

  test("session.create starts the kernel (generated and explicit ids)", async () => {
    const { handler, started } = makeHandler();
    const generated = await handler.dispatch(req("session.create", {}));
    expect(generated.result).toEqual({ sessionId: "generated-1", lastSeq: 1 });
    const explicit = await handler.dispatch(
      req("session.create", { sessionId: "s1" }, 2),
    );
    expect(explicit.result).toMatchObject({ sessionId: "s1" });
    expect(started).toEqual(["generated-1", "s1"]);
  });

  test("create → turn.submit → events flow; runTurn gets sessionId+text", async () => {
    const { handler, turns } = makeHandler();
    await handler.dispatch(req("session.create", { sessionId: "s1" }));
    const submitted = await handler.dispatch(
      req("turn.submit", { sessionId: "s1", text: "hello" }, 2),
    );
    expect(submitted.error).toBeUndefined();
    expect(submitted.result).toMatchObject({ sessionId: "s1" });
    expect(turns).toEqual([{ sessionId: "s1", text: "hello" }]);

    const seen = await take(handler.eventsFrom(0), 3);
    expect(seen.map((e) => e.type)).toEqual([
      "session.created",
      "turn.accepted",
      "turn.completed",
    ]);
    expect(seen.map((e) => e.seq)).toEqual([1, 2, 3]);
    expect(seen.every((e) => e.sessionId === "s1")).toBe(true);
    const tail = await take(handler.eventsFrom(2), 1);
    expect(tail.map((e) => e.type)).toEqual(["turn.completed"]);
    expect(tail.map((e) => e.seq)).toEqual([3]);
  });

  test("session.resume re-attaches a known session; unknown is typed", async () => {
    const { handler } = makeHandler();
    await handler.dispatch(req("session.create", { sessionId: "s1" }));
    const resumed = await handler.dispatch(
      req("session.resume", { sessionId: "s1", lastSeq: 1 }, 2),
    );
    expect(resumed.error).toBeUndefined();
    expect(resumed.result).toMatchObject({ sessionId: "s1", lastSeq: 2 });

    const missing = await handler.dispatch(
      req("session.resume", { sessionId: "nope" }, 3),
    );
    expect(missing.error?.code).toBe(SESSION_ERROR_CODES.sessionNotFound);
    expect(missing.error?.data).toMatchObject({ kind: "session_not_found" });
  });

  test("session.fork copies lastSeq into a started new session", async () => {
    const { handler, started } = makeHandler();
    await handler.dispatch(req("session.create", { sessionId: "s1" }));
    await handler.dispatch(req("turn.submit", { sessionId: "s1", text: "hi" }));
    const forked = await handler.dispatch(
      req("session.fork", { sessionId: "s1", newSessionId: "s2" }, 2),
    );
    expect(forked.result).toMatchObject({ sessionId: "s2", lastSeq: 4 });
    expect(started).toContain("s2");
    const missing = await handler.dispatch(
      req("session.fork", { sessionId: "nope" }),
    );
    expect(missing.error?.code).toBe(SESSION_ERROR_CODES.sessionNotFound);
  });

  test("session.list merges kernel and backend sessions", async () => {
    const { handler } = makeHandler();
    await handler.dispatch(req("session.create", { sessionId: "s1" }));
    await handler.dispatch(req("session.create", { sessionId: "s2" }));
    const listed = await handler.dispatch(req("session.list", {}, 2));
    const result = listed.result as {
      sessions: { sessionId: string }[];
    };
    expect(result.sessions.map((s) => s.sessionId).sort()).toEqual([
      "s1",
      "s2",
    ]);
  });

  test("turn.submit validates params and session; run failure is typed", async () => {
    const { handler } = makeHandler();
    const noText = await handler.dispatch(
      req("turn.submit", { sessionId: "s1" }),
    );
    expect(noText.error?.code).toBe(-32602);
    const unknown = await handler.dispatch(
      req("turn.submit", { sessionId: "nope", text: "x" }, 2),
    );
    expect(unknown.error?.code).toBe(SESSION_ERROR_CODES.sessionNotFound);

    const failing = makeHandler({
      kernel: {
        sessionIds: () => ["s1"],
        start: async () => {},
        runTurn: async () => {
          throw new Error("boom");
        },
      },
    });
    await failing.handler.dispatch(req("session.create", { sessionId: "s1" }));
    const failed = await failing.handler.dispatch(
      req("turn.submit", { sessionId: "s1", text: "x" }, 2),
    );
    expect(failed.error?.code).toBe(-32603);
    expect(failed.error?.message).toBe("boom");
    const seen = await take(failing.handler.eventsFrom(0), 3);
    expect(seen.map((e) => e.type)).toContain("turn.failed");
  });

  test("optional seams delegate: interrupt, approval, mode, world, ledger, checkpoint, capabilities", async () => {
    const calls: string[] = [];
    const record = (name: string) => (input: { sessionId?: string }) => {
      calls.push(`${name}:${input.sessionId ?? "-"}`);
      return { ok: name };
    };
    const { handler } = makeHandler({
      interruptTurn: record("interrupt"),
      respondApproval: record("approval"),
      setMode: record("mode"),
      queryWorld: record("world"),
      getLedger: record("ledger"),
      restoreCheckpoint: record("checkpoint"),
      listCapabilities: () => ({ tools: ["read"] }),
    });
    await handler.dispatch(req("session.create", { sessionId: "s1" }));
    const cases: [SessionRequest["method"], Record<string, unknown>][] = [
      ["turn.interrupt", { sessionId: "s1" }],
      ["approval.respond", { sessionId: "s1", approved: true }],
      ["mode.set", { sessionId: "s1", mode: "propose" }],
      ["world.query", { sessionId: "s1", query: "files" }],
      ["ledger.get", { sessionId: "s1" }],
      ["checkpoint.restore", { sessionId: "s1", checkpointId: "c1" }],
      ["capabilities.list", {}],
    ];
    for (const [method, params] of cases) {
      const res = await handler.dispatch(req(method, params));
      expect(res.error).toBeUndefined();
    }
    const caps = await handler.dispatch(req("capabilities.list", {}));
    expect(caps.result).toEqual({ tools: ["read"] });
    expect(calls).toEqual([
      "interrupt:s1",
      "approval:s1",
      "mode:s1",
      "world:s1",
      "ledger:s1",
      "checkpoint:s1",
    ]);
  });

  test("without a seam, session-scoped methods are typed not-implemented", async () => {
    const { handler } = makeHandler();
    await handler.dispatch(req("session.create", { sessionId: "s1" }));
    for (const method of [
      "turn.interrupt",
      "approval.respond",
      "world.query",
      "ledger.get",
      "checkpoint.restore",
      "capabilities.list",
    ] as const) {
      const params = method === "capabilities.list" ? {} : { sessionId: "s1" };
      const res = await handler.dispatch(req(method, params));
      expect(res.error?.code).toBe(SESSION_ERROR_CODES.notImplemented);
      expect(res.error?.data).toMatchObject({ kind: "not_implemented" });
    }
    const unknown = await handler.dispatch(
      req("world.query", { sessionId: "nope" }),
    );
    expect(unknown.error?.code).toBe(SESSION_ERROR_CODES.sessionNotFound);
  });

  test("capabilities.list delegates to the injected registry; hook overrides", async () => {
    const grant = (
      raw: string,
      scope: CapabilityGrant["capability"]["scope"],
      allowed: boolean,
    ): CapabilityGrant => {
      const id = capabilityId(raw);
      if (id === null) throw new Error(`bad test id ${raw}`);
      return { capability: { id, scope, description: raw }, allowed };
    };
    const grants = [
      grant("fs.read", "fs", true),
      grant("shell.exec", "shell", false),
    ];
    const registry = createCapabilityRegistry(grants);

    const viaRegistry = makeHandler({ capabilities: registry }).handler;
    const listed = await viaRegistry.dispatch(req("capabilities.list", {}));
    expect(listed.error).toBeUndefined();
    expect(listed.result).toEqual({ capabilities: grants });

    const viaHook = makeHandler({
      capabilities: registry,
      listCapabilities: () => ({ custom: true }),
    }).handler;
    const hooked = await viaHook.dispatch(req("capabilities.list", {}));
    expect(hooked.result).toEqual({ custom: true });
  });

  test("turn.interrupt falls back to kernel.interruptTurn when no hook given", async () => {
    const interrupted: string[] = [];
    const kernel: SessionKernelLike = {
      sessionIds: () => ["s1"],
      start: async () => {},
      runTurn: async () => {},
      interruptTurn: ({ sessionId }) => {
        interrupted.push(sessionId);
      },
    };
    const handler = createSessionHandler({
      backend: createLocalBackend(),
      kernel,
    });
    await handler.dispatch(req("session.create", { sessionId: "s1" }));
    const res = await handler.dispatch(
      req("turn.interrupt", { sessionId: "s1" }, 2),
    );
    expect(res.error).toBeUndefined();
    expect(interrupted).toEqual(["s1"]);
  });

  test("world.query projects the injected world model; hook overrides", async () => {
    const model = createWorldModel();
    model.addEntity({
      id: fileEntityId("src/a.ts")!,
      type: "File",
      props: { path: "src/a.ts", hash: "abc" },
      provenance: { source: "read tool", trust: "tool-data" },
    });
    const { handler } = makeHandler({ worldModel: model });
    await handler.dispatch(req("session.create", { sessionId: "s1" }));

    const missingBudget = await handler.dispatch(
      req("world.query", { sessionId: "s1" }, 2),
    );
    expect(missingBudget.error?.data).toMatchObject({
      kind: "invalid_params",
      field: "budgetTokens",
    });

    const queried = await handler.dispatch(
      req("world.query", { sessionId: "s1", budgetTokens: 1000 }, 3),
    );
    expect(queried.error).toBeUndefined();
    const result = queried.result as {
      spans: { instruction: boolean }[];
      text: string;
    };
    expect(result.spans).toHaveLength(1);
    expect(result.spans[0]!.instruction).toBe(false);
    expect(result.text).toContain("File src/a.ts");

    const hooked = makeHandler({
      worldModel: model,
      queryWorld: () => ({ custom: true }),
    }).handler;
    await hooked.dispatch(req("session.create", { sessionId: "s1" }));
    const custom = await hooked.dispatch(
      req("world.query", { sessionId: "s1" }, 2),
    );
    expect(custom.result).toEqual({ custom: true });
  });

  test("checkpoint.restore loads from the injected store for host application", async () => {
    const checkpoint: SessionCheckpoint = {
      version: 1,
      id: "cp1",
      createdAt: "2026-12-09T00:00:00.000Z",
      history: [],
    };
    const { handler } = makeHandler({
      sessionStore: fakeStore([checkpoint]),
    });
    await handler.dispatch(req("session.create", { sessionId: "s1" }));

    const missingId = await handler.dispatch(
      req("checkpoint.restore", { sessionId: "s1" }, 2),
    );
    expect(missingId.error?.data).toMatchObject({
      kind: "invalid_params",
      field: "checkpointId",
    });

    const restored = await handler.dispatch(
      req("checkpoint.restore", { sessionId: "s1", checkpointId: "cp1" }, 3),
    );
    expect(restored.error).toBeUndefined();
    expect(restored.result).toEqual({ sessionId: "s1", checkpoint });

    const unknown = await handler.dispatch(
      req("checkpoint.restore", { sessionId: "s1", checkpointId: "nope" }, 4),
    );
    expect(unknown.error?.data).toMatchObject({
      kind: "checkpoint_not_found",
      checkpointId: "nope",
    });
  });

  test("mode.set defaults to the backend approve mode; fork inherits it", async () => {
    const backend = createLocalBackend();
    const { kernel } = fakeKernel();
    const handler = createSessionHandler({ backend, kernel });
    await handler.dispatch(req("session.create", { sessionId: "s1" }));
    expect(backend.sessions.get("s1")?.mode).toBe("sync");

    const invalid = await handler.dispatch(
      req("mode.set", { sessionId: "s1", mode: "propose" }, 2),
    );
    expect(invalid.error?.data).toMatchObject({
      kind: "invalid_params",
      field: "mode",
    });

    const set = await handler.dispatch(
      req("mode.set", { sessionId: "s1", mode: "async" }, 3),
    );
    expect(set.result).toEqual({ sessionId: "s1", mode: "async" });
    expect(backend.sessions.get("s1")?.mode).toBe("async");

    await handler.dispatch(
      req("session.fork", { sessionId: "s1", newSessionId: "s2" }, 4),
    );
    expect(backend.sessions.get("s2")?.mode).toBe("async");
  });

  test("approval.respond delivers to the injected responder registry", async () => {
    const responder = createApprovalResponder();
    const waiting = responder.waitForApproval({
      id: "ap-9",
      sessionId: "s1",
    });
    const { handler } = makeHandler({ approvalResponder: responder });
    await handler.dispatch(req("session.create", { sessionId: "s1" }));

    const missing = await handler.dispatch(
      req("approval.respond", { sessionId: "s1", approvalId: "ap-9" }, 2),
    );
    expect(missing.error?.data).toMatchObject({
      kind: "invalid_params",
      field: "approved",
    });
    expect(responder.pending("ap-9")).toBe(true);

    const unknown = await handler.dispatch(
      req(
        "approval.respond",
        { sessionId: "s1", approvalId: "nope", approved: true },
        3,
      ),
    );
    expect(unknown.error?.data).toMatchObject({
      kind: "approval_not_found",
      approvalId: "nope",
    });

    const delivered = await handler.dispatch(
      req(
        "approval.respond",
        { sessionId: "s1", approvalId: "ap-9", approved: true },
        4,
      ),
    );
    expect(delivered.result).toEqual({
      sessionId: "s1",
      approvalId: "ap-9",
      approved: true,
      delivered: true,
    });
    await expect(waiting).resolves.toBe(true);
  });

  test("ledger.get returns the provider payload; hook overrides", async () => {
    const ledger = { evidence: [], claims: [], mutations: {} };
    const { handler } = makeHandler({
      ledgerForSession: (sessionId) =>
        sessionId === "s1" ? ledger : undefined,
    });
    await handler.dispatch(req("session.create", { sessionId: "s1" }));
    await handler.dispatch(req("session.create", { sessionId: "s2" }, 2));

    const found = await handler.dispatch(
      req("ledger.get", { sessionId: "s1" }, 3),
    );
    expect(found.result).toEqual({ sessionId: "s1", ledger });

    const missing = await handler.dispatch(
      req("ledger.get", { sessionId: "s2" }, 4),
    );
    expect(missing.error?.data).toMatchObject({
      kind: "ledger_not_found",
      sessionId: "s2",
    });

    const hooked = makeHandler({
      ledgerForSession: () => ledger,
      getLedger: () => ({ custom: true }),
    }).handler;
    await hooked.dispatch(req("session.create", { sessionId: "s1" }));
    const custom = await hooked.dispatch(
      req("ledger.get", { sessionId: "s1" }, 2),
    );
    expect(custom.result).toEqual({ custom: true });
  });

  test("session.reset delegates to the reset seam; absent seam is typed", async () => {
    const without = makeHandler().handler;
    await without.dispatch(req("session.create", { sessionId: "s1" }));
    const missing = await without.dispatch(
      req("session.reset", { sessionId: "s1" }, 2),
    );
    expect(missing.error?.code).toBe(SESSION_ERROR_CODES.notImplemented);

    const resetFor: string[] = [];
    const { handler } = makeHandler({
      resetSession: ({ sessionId }) => {
        resetFor.push(sessionId);
      },
    });
    await handler.dispatch(req("session.create", { sessionId: "s1" }));
    const res = await handler.dispatch(
      req("session.reset", { sessionId: "s1" }, 2),
    );
    expect(res.error).toBeUndefined();
    expect(resetFor).toEqual(["s1"]);
  });

  test("session.resume with items delegates to the resume seam", async () => {
    const seen: { sessionId: string; items: readonly unknown[] }[] = [];
    const { handler } = makeHandler({
      resumeSession: (input) => {
        seen.push(input);
      },
    });
    await handler.dispatch(req("session.create", { sessionId: "s1" }));
    const items = [{ role: "user", text: "hi" }];
    const res = await handler.dispatch(
      req("session.resume", { sessionId: "s1", items }, 2),
    );
    expect(res.error).toBeUndefined();
    expect(seen).toEqual([{ sessionId: "s1", items }]);
    expect(res.result).toMatchObject({ resumedItems: 1 });

    const bad = await handler.dispatch(
      req("session.resume", { sessionId: "s1", items: "nope" }, 3),
    );
    expect(bad.error?.code).toBe(-32602);
  });

  test("all 14 methods are reachable through dispatch without throwing", async () => {
    const { handler } = makeHandler();
    expect(SESSION_METHODS).toHaveLength(14);
    for (const [index, method] of SESSION_METHODS.entries()) {
      const res = await handler.dispatch(
        req(method, { sessionId: "s1", text: "hi", mode: "apply" }, index),
      );
      expect(res.jsonrpc).toBe("2.0");
      expect(res.id).toBe(index);
      expect(res.result !== undefined || res.error !== undefined).toBe(true);
    }
  });

  test("unknown method is a typed method-not-found response", async () => {
    const { handler } = makeHandler();
    const res = await handler.dispatch({
      jsonrpc: "2.0",
      method: "turn.unknown" as SessionRequest["method"],
      id: 9,
    });
    expect(res.error?.code).toBe(-32601);
  });

  test("eventsFrom delegates to an injected event source when present", async () => {
    const injected: SessionEvent = {
      seq: 5,
      sessionId: "s1",
      ts: "2026-12-09T00:00:00.000Z",
      type: "injected.event",
    };
    const { handler } = makeHandler({
      eventsFrom: async function* () {
        yield injected;
      },
    });
    expect(await take(handler.eventsFrom(0), 1)).toEqual([injected]);
  });
});

describe("session.close", () => {
  test("closing a known session detaches the backend, emits session.closed, and blocks later turns", async () => {
    const backend = createLocalBackend();
    const { kernel } = fakeKernel();
    const handler = createSessionHandler({ backend, kernel });
    await handler.dispatch(req("session.create", { sessionId: "s1" }));

    const closed = await handler.dispatch(
      req("session.close", { sessionId: "s1" }, 2),
    );
    expect(closed.error).toBeUndefined();
    expect(closed.result).toEqual({ sessionId: "s1", lastSeq: 2 });
    // backend.detach (local-backend.ts) removes the backend session.
    expect(backend.sessions.has("s1")).toBe(false);

    const seen = await take(handler.eventsFrom(0), 2);
    expect(seen.map((e) => e.type)).toEqual([
      "session.created",
      "session.closed",
    ]);

    const turn = await handler.dispatch(
      req("turn.submit", { sessionId: "s1", text: "hi" }, 3),
    );
    expect(turn.error?.code).toBe(SESSION_ERROR_CODES.sessionNotFound);
    const resumed = await handler.dispatch(
      req("session.resume", { sessionId: "s1" }, 4),
    );
    expect(resumed.error?.code).toBe(SESSION_ERROR_CODES.sessionNotFound);

    const listed = await handler.dispatch(req("session.list", {}, 5));
    expect(listed.result).toEqual({ sessions: [] });

    const recreated = await handler.dispatch(
      req("session.create", { sessionId: "s1" }, 6),
    );
    expect(recreated.error).toBeUndefined();
    const turnAfterRecreate = await handler.dispatch(
      req("turn.submit", { sessionId: "s1", text: "hi" }, 7),
    );
    expect(turnAfterRecreate.error).toBeUndefined();
  });

  test("double close is idempotent and emits session.closed once", async () => {
    const { handler } = makeHandler();
    await handler.dispatch(req("session.create", { sessionId: "s1" }));
    const first = await handler.dispatch(
      req("session.close", { sessionId: "s1" }, 2),
    );
    const second = await handler.dispatch(
      req("session.close", { sessionId: "s1" }, 3),
    );
    expect(second.error).toBeUndefined();
    expect(second.result).toEqual(first.result);
    const seen = await take(handler.eventsFrom(0), 2);
    expect(seen.map((e) => e.type)).toEqual([
      "session.created",
      "session.closed",
    ]);
  });

  test("closing an unknown session succeeds idempotently; missing id is invalid", async () => {
    const { handler } = makeHandler();
    const closed = await handler.dispatch(
      req("session.close", { sessionId: "nope" }, 2),
    );
    expect(closed.error).toBeUndefined();
    expect(closed.result).toEqual({ sessionId: "nope", lastSeq: 0 });
    const missing = await handler.dispatch(req("session.close", {}, 3));
    expect(missing.error?.code).toBe(-32602);
    expect(missing.error?.data).toMatchObject({
      kind: "invalid_params",
      field: "sessionId",
    });
  });

  test("closeSession seam runs once for a known session", async () => {
    const closedFor: string[] = [];
    const { handler } = makeHandler({
      closeSession: ({ sessionId }) => {
        closedFor.push(sessionId);
      },
    });
    await handler.dispatch(req("session.create", { sessionId: "s1" }));
    await handler.dispatch(req("session.close", { sessionId: "s1" }, 2));
    await handler.dispatch(req("session.close", { sessionId: "s1" }, 3));
    await handler.dispatch(req("session.close", { sessionId: "nope" }, 4));
    expect(closedFor).toEqual(["s1"]);
  });
});
