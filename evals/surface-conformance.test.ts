import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import {
  createFakeSurface,
  resolveSurface,
  SurfaceNotImplementedError,
  type FakeSurface,
} from "./surface-harness";
import { createKernelProcess } from "../packages/core/src/kernel/process";
import { fileEntityId } from "../packages/core/src/ontology/ids";
import { createWorldModel } from "../packages/core/src/ontology/world-model";
import { createLocalBackend } from "../packages/core/src/protocols/local-backend";
import { createSessionHandler } from "../packages/core/src/protocols/session-handler";
import { createApprovalResponder } from "../packages/core/src/protocols/approval-responder";
import { createResponderApprovalGate } from "../packages/core/src/protocols/approval-gate";
import { createSessionClient } from "../packages/core/src/protocols/session-client";
import {
  attachSessionTransport,
  type ByteStreamPeer,
} from "../packages/core/src/protocols/transport-socket";
import {
  PROTOCOL_VERSION,
  type SessionEvent,
  type SessionRequest,
} from "../packages/core/src/protocols/session";
import {
  createSessionLinks,
  delegateToChild,
  tapSessionEvents,
} from "../packages/core/src/protocols/session-links";

/**
 * Real surface: the actual P2 handler over a real KernelProcess and local
 * backend, conforming to the same FakeSurface shape the fake implements.
 * The agent boundary (runTurn) is the only stub.
 */
function makeRealHandler() {
  const kernel = createKernelProcess({ runTurn: async () => {} });
  return createSessionHandler({
    backend: createLocalBackend(),
    kernel,
    createSessionId: () => "real-1",
    now: () => "2026-12-09T00:00:00.000Z",
  });
}

function createRealSurface(): FakeSurface {
  return makeRealHandler();
}

/** In-memory duplex pair (mirrors protocols/transport-socket.test.ts). */
function createDuplexPair(): [ByteStreamPeer, ByteStreamPeer] {
  const aListeners = new Set<(chunk: string | Uint8Array) => void>();
  const bListeners = new Set<(chunk: string | Uint8Array) => void>();
  const deliver = (
    listeners: Set<(chunk: string | Uint8Array) => void>,
    chunk: string | Uint8Array,
  ) => {
    for (const cb of [...listeners]) cb(chunk);
  };
  const a: ByteStreamPeer = {
    write: (chunk) => deliver(bListeners, chunk),
    onData: (cb) => {
      aListeners.add(cb);
      return () => {
        aListeners.delete(cb);
      };
    },
  };
  const b: ByteStreamPeer = {
    write: (chunk) => deliver(aListeners, chunk),
    onData: (cb) => {
      bListeners.add(cb);
      return () => {
        bListeners.delete(cb);
      };
    },
  };
  return [a, b];
}

async function takeEvents(
  surface: FakeSurface,
  lastSeq: number,
  count: number,
): Promise<SessionEvent[]> {
  const seen: SessionEvent[] = [];
  for await (const event of surface.eventsFrom(lastSeq)) {
    seen.push(event);
    if (seen.length >= count) break;
  }
  return seen;
}

describe("fake surface conformance", () => {
  test("a compatible profile is accepted", () => {
    const surface = createFakeSurface();
    const result = surface.handshake({
      protocolVersion: "1.0.0",
      approve: "sync",
      policyCeiling: "apply",
    });
    expect(result.accepted).toBe(true);
  });

  test("an incompatible version is refused", () => {
    const surface = createFakeSurface();
    const result = surface.handshake({
      protocolVersion: "2.0.0",
      approve: "sync",
      policyCeiling: "apply",
    });
    expect(result.accepted).toBe(false);
  });

  test("a command returns a response with the same id", async () => {
    const surface = createFakeSurface();
    const response = await surface.dispatch({
      jsonrpc: "2.0",
      method: "session.create",
      params: { cwd: "/demo" },
      id: 7,
    });
    expect(response.id).toBe(7);
    expect(response.result).toBeDefined();
    expect(response.error).toBeUndefined();
  });

  test("events resume after lastSeq", async () => {
    const surface = createFakeSurface();
    const collected = [];
    for await (const event of surface.eventsFrom(1)) collected.push(event);
    expect(collected.length).toBeGreaterThan(0);
    for (const event of collected) expect(event.seq).toBeGreaterThan(1);
  });

  test("the cli selector resolves to a working surface", () => {
    const surface = resolveSurface("cli");
    const result = surface.handshake({
      protocolVersion: "1.0.0",
      approve: "sync",
      policyCeiling: "apply",
    });
    expect(result.accepted).toBe(true);
  });

  test("the terminal alias resolves to the same cli surface", () => {
    const surface = resolveSurface("terminal");
    const result = surface.handshake({
      protocolVersion: "1.0.0",
      approve: "sync",
      policyCeiling: "apply",
    });
    expect(result.accepted).toBe(true);
  });

  test("the web selector is stubbed red until its tranche lands", () => {
    expect(() => resolveSurface("web")).toThrow(SurfaceNotImplementedError);
    try {
      resolveSurface("web");
    } catch (error) {
      expect(error).toBeInstanceOf(SurfaceNotImplementedError);
      if (error instanceof SurfaceNotImplementedError) {
        expect(error.surface).toBe("web");
      }
    }
  });

  test("the desktop selector is stubbed red until its tranche lands", () => {
    expect(() => resolveSurface("desktop")).toThrow(SurfaceNotImplementedError);
    try {
      resolveSurface("desktop");
    } catch (error) {
      expect(error).toBeInstanceOf(SurfaceNotImplementedError);
      if (error instanceof SurfaceNotImplementedError) {
        expect(error.surface).toBe("desktop");
      }
    }
  });

  test("an unknown selector fails instead of picking a surface", () => {
    expect(() => resolveSurface("carrier-pigeon")).toThrow(/unknown surface/);
  });

  test("the harness speaks only the public protocol", () => {
    const source = readFileSync(
      join(import.meta.dir, "surface-harness.ts"),
      "utf8",
    );
    expect(source).not.toMatch(/@morse\/core\//);
    expect(source).not.toMatch(/internal\//);
  });
});

describe("real surface conformance", () => {
  test("a compatible profile is accepted; incompatible version refused", () => {
    const surface = createRealSurface();
    expect(
      surface.handshake({
        protocolVersion: PROTOCOL_VERSION,
        approve: "sync",
        policyCeiling: "apply",
      }).accepted,
    ).toBe(true);
    expect(
      surface.handshake({
        protocolVersion: "99.0.0",
        approve: "sync",
        policyCeiling: "apply",
      }).accepted,
    ).toBe(false);
  });

  test("create and submit flow over the real kernel with sequenced events", async () => {
    const surface = createRealSurface();
    const created = await surface.dispatch({
      jsonrpc: "2.0",
      method: "session.create",
      params: { sessionId: "s1" },
      id: 7,
    });
    expect(created.id).toBe(7);
    expect(created.error).toBeUndefined();
    expect(created.result).toMatchObject({ sessionId: "s1" });

    const submitted = await surface.dispatch({
      jsonrpc: "2.0",
      method: "turn.submit",
      params: { sessionId: "s1", text: "hello conformance" },
      id: 8,
    });
    expect(submitted.error).toBeUndefined();

    const seen = await takeEvents(surface, 0, 3);
    expect(seen.map((e) => e.type)).toEqual([
      "session.created",
      "turn.accepted",
      "turn.completed",
    ]);
    expect(seen.map((e) => e.seq)).toEqual([1, 2, 3]);

    const tail = await takeEvents(surface, 2, 1);
    expect(tail.map((e) => e.seq)).toEqual([3]);
  });

  test("unknown session submit is a typed session_not_found", async () => {
    const surface = createRealSurface();
    const response = await surface.dispatch({
      jsonrpc: "2.0",
      method: "turn.submit",
      params: { sessionId: "nope", text: "x" },
      id: 9,
    });
    expect(response.error?.code).toBe(-32004);
    expect(response.error?.data).toMatchObject({
      kind: "session_not_found",
    });
  });

  test("wire surface: session client over transport drives the same handler", async () => {
    const handler = makeRealHandler();
    const [clientPeer, serverPeer] = createDuplexPair();
    const transport = attachSessionTransport(handler, serverPeer);
    const client = createSessionClient(clientPeer);

    const accepted = await client.handshake({
      protocolVersion: PROTOCOL_VERSION,
      approve: "sync",
      policyCeiling: "apply",
    });
    expect(accepted.error).toBeUndefined();
    expect(accepted.result).toMatchObject({ accepted: true });

    const created = await client.dispatch("session.create", {
      sessionId: "s1",
    });
    expect(created.error).toBeUndefined();
    expect(created.result).toMatchObject({ sessionId: "s1" });

    const submitted = await client.dispatch("turn.submit", {
      sessionId: "s1",
      text: "hello wire",
    });
    expect(submitted.error).toBeUndefined();

    const seen: SessionEvent[] = [];
    for await (const event of client.events) {
      seen.push(event);
      if (seen.length >= 3) break;
    }
    expect(seen.map((e) => e.type)).toEqual([
      "session.created",
      "turn.accepted",
      "turn.completed",
    ]);
    expect(seen.map((e) => e.seq)).toEqual([1, 2, 3]);

    client.close();
    transport.close();
  });

  test("wire surface: turn.interrupt aborts the running kernel turn", async () => {
    let releaseTurn!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseTurn = resolve;
    });
    let turnAborted = false;
    let turnStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      turnStarted = resolve;
    });
    const gatedKernel = createKernelProcess({
      runTurn: async ({ signal }) => {
        turnStarted();
        await new Promise<void>((resolve) => {
          signal.addEventListener("abort", () => {
            turnAborted = true;
            resolve();
          });
          void gate.then(resolve);
        });
        if (signal.aborted) throw new Error("turn aborted");
      },
    });
    const gatedHandler = createSessionHandler({
      backend: createLocalBackend(),
      kernel: gatedKernel,
      now: () => "2026-12-09T00:00:00.000Z",
    });
    const [clientPeer, serverPeer] = createDuplexPair();
    const transport = attachSessionTransport(gatedHandler, serverPeer);
    const client = createSessionClient(clientPeer);

    await client.handshake({
      protocolVersion: PROTOCOL_VERSION,
      approve: "sync",
      policyCeiling: "apply",
    });
    await client.dispatch("session.create", { sessionId: "s1" });

    const submitted = client.dispatch("turn.submit", {
      sessionId: "s1",
      text: "long turn",
    });
    await started;

    const interrupted = await client.dispatch("turn.interrupt", {
      sessionId: "s1",
    });
    expect(interrupted.error).toBeUndefined();
    const submitResponse = await submitted;
    expect(turnAborted).toBe(true);
    expect(submitResponse.error).toBeDefined();

    const seen: SessionEvent[] = [];
    for await (const event of client.events) {
      seen.push(event);
      if (seen.length >= 3) break;
    }
    expect(seen.map((e) => e.type)).toEqual([
      "session.created",
      "turn.accepted",
      "turn.failed",
    ]);

    client.close();
    transport.close();
    releaseTurn();
  });

  test("wire surface: approval gate settles via client approval.respond", async () => {
    const responder = createApprovalResponder();
    let counter = 0;
    const gate = createResponderApprovalGate(responder, {
      sessionId: "s1",
      createApprovalId: () => `ap-wire-${++counter}`,
    });
    const gatedHandler = createSessionHandler({
      backend: createLocalBackend(),
      kernel: createKernelProcess({ runTurn: async () => {} }),
      approvalResponder: responder,
      now: () => "2026-12-09T00:00:00.000Z",
    });
    const [clientPeer, serverPeer] = createDuplexPair();
    const transport = attachSessionTransport(gatedHandler, serverPeer);
    const client = createSessionClient(clientPeer);

    await client.handshake({
      protocolVersion: PROTOCOL_VERSION,
      approve: "sync",
      policyCeiling: "apply",
    });
    await client.dispatch("session.create", { sessionId: "s1" });

    const asking = gate.approve({ command: "make deploy", cwd: "/work" });
    expect(responder.pending("ap-wire-1")).toBe(true);

    const granted = await client.dispatch("approval.respond", {
      sessionId: "s1",
      approvalId: "ap-wire-1",
      approved: true,
    });
    expect(granted.error).toBeUndefined();
    expect(granted.result).toMatchObject({ delivered: true });
    await expect(asking).resolves.toBe(true);

    const deniedAsking = gate.approve({ command: "rm -rf x", cwd: "/work" });
    const denied = await client.dispatch("approval.respond", {
      sessionId: "s1",
      approvalId: "ap-wire-2",
      approved: false,
    });
    expect(denied.error).toBeUndefined();
    await expect(deniedAsking).resolves.toBe(false);

    client.close();
    transport.close();
  });

  test("wire surface: delegateToChild forks and submits over the transport", async () => {
    const handler = makeRealHandler();
    const links = createSessionLinks({
      now: () => "2026-12-09T00:00:00.000Z",
    });
    const delegate = links.grant({
      mode: "delegate",
      parentSessionId: "parent",
    });
    const [clientPeer, serverPeer] = createDuplexPair();
    const transport = attachSessionTransport(handler, serverPeer);
    const client = createSessionClient(clientPeer);
    const wireHandler = {
      dispatch: (request: SessionRequest) =>
        client.dispatch(request.method, request.params),
    };

    await client.handshake({
      protocolVersion: PROTOCOL_VERSION,
      approve: "sync",
      policyCeiling: "apply",
    });
    await client.dispatch("session.create", { sessionId: "parent" });

    const outcome = await delegateToChild(
      wireHandler,
      links,
      delegate.id,
      "child-1",
      "do the delegated thing",
    );
    expect(outcome.parentSessionId).toBe("parent");
    expect(outcome.childSessionId).toBe("child-1");
    expect(outcome.response.error).toBeUndefined();
    expect(links.get(delegate.id)?.childSessionId).toBe("child-1");

    const seen: SessionEvent[] = [];
    for await (const event of client.events) {
      seen.push(event);
      if (seen.length >= 4) break;
    }
    expect(seen.map((e) => e.type)).toEqual([
      "session.created",
      "session.forked",
      "turn.accepted",
      "turn.completed",
    ]);
    expect(seen.map((e) => e.seq)).toEqual([1, 2, 3, 4]);

    client.close();
    transport.close();
  });

  test("wire surface: tap yields only the target session events", async () => {
    const handler = makeRealHandler();
    const links = createSessionLinks({
      now: () => "2026-12-09T00:00:00.000Z",
    });
    const tap = links.grant({
      mode: "tap",
      parentSessionId: "parent",
      childSessionId: "target",
    });
    const [clientPeer, serverPeer] = createDuplexPair();
    const transport = attachSessionTransport(handler, serverPeer);
    const client = createSessionClient(clientPeer);

    await client.handshake({
      protocolVersion: PROTOCOL_VERSION,
      approve: "sync",
      policyCeiling: "apply",
    });
    await client.dispatch("session.create", { sessionId: "parent" });
    await client.dispatch("session.create", { sessionId: "target" });
    await client.dispatch("turn.submit", {
      sessionId: "parent",
      text: "noisy",
    });
    await client.dispatch("turn.submit", {
      sessionId: "target",
      text: "signal",
    });

    const tapped: SessionEvent[] = [];
    const tapHandler = { eventsFrom: () => client.events };
    for await (const event of tapSessionEvents(tapHandler, links, tap.id)) {
      tapped.push(event);
      if (tapped.length >= 3) break;
    }
    expect(tapped.map((e) => e.type)).toEqual([
      "session.created",
      "turn.accepted",
      "turn.completed",
    ]);
    expect(tapped.map((e) => e.seq)).toEqual([2, 5, 6]);
    expect(tapped.every((e) => e.sessionId === "target")).toBe(true);

    client.close();
    transport.close();
  });

  test("wire surface: borrow world.query returns the child projection", async () => {
    const model = createWorldModel();
    model.addEntity({
      id: fileEntityId("src/a.ts")!,
      type: "File",
      props: { path: "src/a.ts", hash: "abc" },
      provenance: { source: "read tool", trust: "tool-data" },
    });
    const gatedHandler = createSessionHandler({
      backend: createLocalBackend(),
      kernel: createKernelProcess({ runTurn: async () => {} }),
      worldModel: model,
      now: () => "2026-12-09T00:00:00.000Z",
    });
    const [clientPeer, serverPeer] = createDuplexPair();
    const transport = attachSessionTransport(gatedHandler, serverPeer);
    const client = createSessionClient(clientPeer);

    await client.handshake({
      protocolVersion: PROTOCOL_VERSION,
      approve: "sync",
      policyCeiling: "apply",
    });
    await client.dispatch("session.create", { sessionId: "child" });

    const queried = await client.dispatch("world.query", {
      sessionId: "child",
      budgetTokens: 1000,
    });
    expect(queried.error).toBeUndefined();
    const result = queried.result as {
      spans: { instruction: boolean }[];
      text: string;
    };
    expect(result.spans).toHaveLength(1);
    expect(result.spans[0]!.instruction).toBe(false);
    expect(result.text).toContain("File src/a.ts");

    client.close();
    transport.close();
  });

  test("wire surface: ledger.get returns the provider payload per session", async () => {
    const ledger = { evidence: [], claims: [], mutations: {} };
    const ledgerHandler = createSessionHandler({
      backend: createLocalBackend(),
      kernel: createKernelProcess({ runTurn: async () => {} }),
      ledgerForSession: (sessionId) =>
        sessionId === "s1" ? ledger : undefined,
      now: () => "2026-12-09T00:00:00.000Z",
    });
    const [clientPeer, serverPeer] = createDuplexPair();
    const transport = attachSessionTransport(ledgerHandler, serverPeer);
    const client = createSessionClient(clientPeer);

    await client.handshake({
      protocolVersion: PROTOCOL_VERSION,
      approve: "sync",
      policyCeiling: "apply",
    });
    await client.dispatch("session.create", { sessionId: "s1" });
    await client.dispatch("session.create", { sessionId: "s2" });

    const found = await client.dispatch("ledger.get", { sessionId: "s1" });
    expect(found.error).toBeUndefined();
    expect(found.result).toEqual({ sessionId: "s1", ledger });

    const missing = await client.dispatch("ledger.get", {
      sessionId: "s2",
    });
    expect(missing.error?.data).toMatchObject({
      kind: "ledger_not_found",
      sessionId: "s2",
    });

    client.close();
    transport.close();
  });

  test("wire surface: checkpoint.restore loads from the injected store", async () => {
    const checkpoint = {
      version: 1 as const,
      id: "cp1",
      createdAt: "2026-12-09T00:00:00.000Z",
      history: [],
    };
    const store = {
      save: async () => ({ id: checkpoint.id, createdAt: checkpoint.createdAt }),
      load: async (id?: string) => (id === "cp1" ? checkpoint : null),
    };
    const checkpointHandler = createSessionHandler({
      backend: createLocalBackend(),
      kernel: createKernelProcess({ runTurn: async () => {} }),
      sessionStore: store,
      now: () => "2026-12-09T00:00:00.000Z",
    });
    const [clientPeer, serverPeer] = createDuplexPair();
    const transport = attachSessionTransport(checkpointHandler, serverPeer);
    const client = createSessionClient(clientPeer);

    await client.handshake({
      protocolVersion: PROTOCOL_VERSION,
      approve: "sync",
      policyCeiling: "apply",
    });
    await client.dispatch("session.create", { sessionId: "s1" });

    const restored = await client.dispatch("checkpoint.restore", {
      sessionId: "s1",
      checkpointId: "cp1",
    });
    expect(restored.error).toBeUndefined();
    expect(restored.result).toEqual({ sessionId: "s1", checkpoint });

    const unknown = await client.dispatch("checkpoint.restore", {
      sessionId: "s1",
      checkpointId: "nope",
    });
    expect(unknown.error?.data).toMatchObject({
      kind: "checkpoint_not_found",
      checkpointId: "nope",
    });

    client.close();
    transport.close();
  });

  test("wire surface: mode.set, session.list, and session.resume", async () => {
    const handler = makeRealHandler();
    const [clientPeer, serverPeer] = createDuplexPair();
    const transport = attachSessionTransport(handler, serverPeer);
    const client = createSessionClient(clientPeer);

    await client.handshake({
      protocolVersion: PROTOCOL_VERSION,
      approve: "sync",
      policyCeiling: "apply",
    });
    await client.dispatch("session.create", { sessionId: "s1" });

    const invalidMode = await client.dispatch("mode.set", {
      sessionId: "s1",
      mode: "propose",
    });
    expect(invalidMode.error?.data).toMatchObject({
      kind: "invalid_params",
      field: "mode",
    });

    const modeSet = await client.dispatch("mode.set", {
      sessionId: "s1",
      mode: "async",
    });
    expect(modeSet.error).toBeUndefined();
    expect(modeSet.result).toEqual({ sessionId: "s1", mode: "async" });

    const listed = await client.dispatch("session.list", {});
    expect(listed.error).toBeUndefined();
    const sessions = (
      listed.result as { sessions: { sessionId: string }[] }
    ).sessions;
    expect(sessions).toContainEqual(
      expect.objectContaining({ sessionId: "s1" }),
    );

    const resumed = await client.dispatch("session.resume", {
      sessionId: "s1",
      lastSeq: 1,
    });
    expect(resumed.error).toBeUndefined();
    expect(resumed.result).toMatchObject({ sessionId: "s1" });

    client.close();
    transport.close();
  });

  test("wire surface: protocol errors terminate the request, not the session", async () => {
    const handler = makeRealHandler();
    const [clientPeer, serverPeer] = createDuplexPair();
    const transport = attachSessionTransport(handler, serverPeer);
    const client = createSessionClient(clientPeer);

    await client.handshake({
      protocolVersion: PROTOCOL_VERSION,
      approve: "sync",
      policyCeiling: "apply",
    });
    await client.dispatch("session.create", { sessionId: "s1" });

    const unknownSession = await client.dispatch("turn.submit", {
      sessionId: "nope",
      text: "x",
    });
    expect(unknownSession.error?.data).toMatchObject({
      kind: "session_not_found",
    });

    const invalidParams = await client.dispatch("turn.submit", {
      sessionId: "s1",
    });
    expect(invalidParams.error?.data).toMatchObject({
      kind: "invalid_params",
    });

    const invalidMode = await client.dispatch("mode.set", {
      sessionId: "s1",
      mode: "propose",
    });
    expect(invalidMode.error?.data).toMatchObject({
      kind: "invalid_params",
      field: "mode",
    });

    const notImplemented = await client.dispatch("ledger.get", {
      sessionId: "s1",
    });
    expect(notImplemented.error?.data).toMatchObject({
      kind: "not_implemented",
    });

    const survived = await client.dispatch("turn.submit", {
      sessionId: "s1",
      text: "still alive",
    });
    expect(survived.error).toBeUndefined();

    const seen: SessionEvent[] = [];
    for await (const event of client.events) {
      seen.push(event);
      if (seen.length >= 3) break;
    }
    expect(seen.map((e) => e.type)).toEqual([
      "session.created",
      "turn.accepted",
      "turn.completed",
    ]);
    expect(seen.map((e) => e.seq)).toEqual([1, 2, 3]);

    client.close();
    transport.close();
  });

  test("wire surface: approval.respond is idempotent after settlement", async () => {
    const responder = createApprovalResponder();
    const gate = createResponderApprovalGate(responder, {
      sessionId: "s1",
      createApprovalId: () => "ap-idem-1",
    });
    const gatedHandler = createSessionHandler({
      backend: createLocalBackend(),
      kernel: createKernelProcess({ runTurn: async () => {} }),
      approvalResponder: responder,
      now: () => "2026-12-09T00:00:00.000Z",
    });
    const [clientPeer, serverPeer] = createDuplexPair();
    const transport = attachSessionTransport(gatedHandler, serverPeer);
    const client = createSessionClient(clientPeer);

    await client.handshake({
      protocolVersion: PROTOCOL_VERSION,
      approve: "sync",
      policyCeiling: "apply",
    });
    await client.dispatch("session.create", { sessionId: "s1" });

    const asking = gate.approve({ command: "make deploy", cwd: "/work" });
    const first = await client.dispatch("approval.respond", {
      sessionId: "s1",
      approvalId: "ap-idem-1",
      approved: true,
    });
    expect(first.error).toBeUndefined();
    await expect(asking).resolves.toBe(true);

    const duplicate = await client.dispatch("approval.respond", {
      sessionId: "s1",
      approvalId: "ap-idem-1",
      approved: true,
    });
    expect(duplicate.error?.data).toMatchObject({
      kind: "approval_not_found",
    });

    const contradictory = await client.dispatch("approval.respond", {
      sessionId: "s1",
      approvalId: "ap-idem-1",
      approved: false,
    });
    expect(contradictory.error?.data).toMatchObject({
      kind: "approval_not_found",
    });
    await expect(asking).resolves.toBe(true);

    client.close();
    transport.close();
  });

  test("wire surface: incompatible handshake is refused, client stays usable", async () => {
    const handler = makeRealHandler();
    const [clientPeer, serverPeer] = createDuplexPair();
    const transport = attachSessionTransport(handler, serverPeer);
    const client = createSessionClient(clientPeer);

    const rejected = await client.handshake({
      protocolVersion: "99.0.0",
      approve: "sync",
      policyCeiling: "apply",
    });
    expect(rejected.error?.data).toMatchObject({
      kind: "handshake_rejected",
    });

    const accepted = await client.handshake({
      protocolVersion: PROTOCOL_VERSION,
      approve: "sync",
      policyCeiling: "apply",
    });
    expect(accepted.error).toBeUndefined();
    expect(accepted.result).toMatchObject({ accepted: true });

    client.close();
    transport.close();
  });
});
