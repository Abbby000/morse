import { describe, expect, test } from "bun:test";
import {
  PROTOCOL_VERSION,
  type SessionEvent,
  type SessionRequest,
} from "@morse/protocol";
import {
  createKernelHost,
  UnsupportedTransportError,
  type KernelHostTransport,
} from "./host";
import { createKernelProcess } from "./process";

const req = (
  method: SessionRequest["method"],
  params?: Record<string, unknown>,
  id: string | number = 1,
): SessionRequest => ({ jsonrpc: "2.0", method, params, id });

async function waitFor(
  seen: readonly SessionEvent[],
  count: number,
  attempt = 0,
): Promise<SessionEvent[]> {
  if (seen.length >= count) return [...seen];
  if (attempt >= 200) {
    throw new Error(
      `timed out waiting for ${count} events, saw ${seen.length}`,
    );
  }
  await new Promise((resolve) => setTimeout(resolve, 5));
  return waitFor(seen, count, attempt + 1);
}

function makeHost() {
  const turns: { sessionId: string; text: string }[] = [];
  const kernel = createKernelProcess({
    runTurn: async (input) => {
      turns.push({ sessionId: input.sessionId, text: input.text });
    },
  });
  const host = createKernelHost({
    kernel,
    now: () => "2026-12-09T00:00:00.000Z",
    profile: {
      protocolVersion: PROTOCOL_VERSION,
      approve: "sync",
      policyCeiling: "apply",
    },
  });
  return { host, kernel, turns };
}

describe("kernel host", () => {
  test("start, embed request, turn submit, replay subscribe, double stop", async () => {
    const { host, kernel, turns } = makeHost();

    const info = await host.start();
    expect(info).toEqual({
      transport: "embed",
      protocolVersion: PROTOCOL_VERSION,
    });

    const endpoint = host.endpointFor("embed");
    expect(endpoint.info).toEqual(info);

    const created = await endpoint.request(
      req("session.create", { sessionId: "s1" }),
    );
    expect(created.error).toBeUndefined();
    expect(kernel.sessionIds()).toEqual(["s1"]);

    const submitted = await endpoint.request(
      req("turn.submit", { sessionId: "s1", text: "hello kernel" }, 2),
    );
    expect(submitted.error).toBeUndefined();
    expect(turns).toEqual([{ sessionId: "s1", text: "hello kernel" }]);

    const seen: SessionEvent[] = [];
    const unsubscribe = endpoint.subscribe(0, (event) => {
      seen.push(event);
    });
    const replayed = await waitFor(seen, 3);
    unsubscribe();
    expect(replayed.map((e) => e.type)).toEqual([
      "session.created",
      "turn.accepted",
      "turn.completed",
    ]);
    expect(replayed.map((e) => e.seq)).toEqual([1, 2, 3]);

    await host.stop();
    expect(kernel.sessionIds()).toEqual([]);
    await host.stop();
    expect(kernel.sessionIds()).toEqual([]);
  });

  test("start and stop are idempotent", async () => {
    const { host, kernel } = makeHost();

    const first = await host.start();
    const second = await host.start();
    expect(second).toEqual(first);

    await host.stop();
    await host.stop();
    expect(kernel.sessionIds()).toEqual([]);

    const endpoint = host.endpointFor("embed");
    expect(() => endpoint.subscribe(0, () => {})).toThrow(
      "kernel host is not started",
    );
    await expect(endpoint.request(req("session.list"))).rejects.toThrow(
      "kernel host is not started",
    );
  });

  test("unsupported transports throw a typed error", () => {
    const { host } = makeHost();
    for (const transport of ["socket", "http-sse", "ws"] as const) {
      const attempt = (): void => {
        host.endpointFor(transport satisfies KernelHostTransport);
      };
      expect(attempt).toThrow(UnsupportedTransportError);
      try {
        host.endpointFor(transport);
        throw new Error("expected endpointFor to throw");
      } catch (error) {
        expect(error).toBeInstanceOf(UnsupportedTransportError);
        expect((error as UnsupportedTransportError).transport).toBe(transport);
      }
    }
  });

  test("sessionProtocol is shared after start and throws when not started", async () => {
    const { host } = makeHost();

    expect(() => host.sessionProtocol()).toThrow("kernel host is not started");

    await host.start();
    const handler = host.sessionProtocol();
    expect(host.sessionProtocol()).toBe(handler);

    const created = await handler.dispatch(
      req("session.create", { sessionId: "s1" }),
    );
    expect(created.error).toBeUndefined();

    await host.stop();
    expect(() => host.sessionProtocol()).toThrow("kernel host is not started");
  });

  test("endpointFor socket returns the injected endpoint once", async () => {
    let builds = 0;
    const injected = createKernelHost({
      runTurn: async () => {},
      createSocketEndpoint: () => {
        builds += 1;
        return {
          info: {
            transport: "socket",
            protocolVersion: PROTOCOL_VERSION,
          },
          request: async (request) => ({
            jsonrpc: "2.0",
            id: request.id ?? null,
            result: { via: "socket" },
          }),
          subscribe: () => () => undefined,
        };
      },
    });

    expect(builds).toBe(0);
    const first = injected.endpointFor("socket");
    const second = injected.endpointFor("socket");
    expect(second).toBe(first);
    expect(builds).toBe(1);
    expect(first.info.transport).toBe("socket");

    await injected.start();
    const response = await first.request(req("session.list"));
    expect(response.result).toEqual({ via: "socket" });
    await injected.stop();
  });

  test("endpointFor http-sse returns the injected endpoint once", async () => {
    let builds = 0;
    const injected = createKernelHost({
      runTurn: async () => {},
      createHttpSseEndpoint: () => {
        builds += 1;
        return {
          info: {
            transport: "http-sse",
            protocolVersion: PROTOCOL_VERSION,
          },
          request: async (request) => ({
            jsonrpc: "2.0",
            id: request.id ?? null,
            result: { via: "http-sse" },
          }),
          subscribe: () => () => undefined,
        };
      },
    });

    expect(builds).toBe(0);
    const first = injected.endpointFor("http-sse");
    const second = injected.endpointFor("http-sse");
    expect(second).toBe(first);
    expect(builds).toBe(1);
    expect(first.info.transport).toBe("http-sse");

    await injected.start();
    const response = await first.request(req("session.list"));
    expect(response.result).toEqual({ via: "http-sse" });
    await injected.stop();
  });

  test("createKernelHost requires a kernel or a runTurn", () => {
    expect(() => createKernelHost({})).toThrow(TypeError);
  });

  test("subscribe drops duplicate and stale seqs from the replay seam", async () => {
    const event = (seq: number): SessionEvent => ({
      seq,
      sessionId: "s1",
      ts: "2026-12-09T00:00:00.000Z",
      type: `event-${seq}`,
    });
    const host = createKernelHost({
      runTurn: async () => {},
      eventsFrom: async function* () {
        yield event(1);
        yield event(1);
        yield event(2);
        yield event(1);
        yield event(3);
      },
    });
    await host.start();
    const seen: SessionEvent[] = [];
    host.endpointFor("embed").subscribe(0, (e) => {
      seen.push(e);
    });
    const delivered = await waitFor(seen, 3);
    expect(delivered.map((e) => e.seq)).toEqual([1, 2, 3]);
    await host.stop();
  });

  test("a live subscription receives turn events after create", async () => {
    const { host } = makeHost();
    await host.start();
    const endpoint = host.endpointFor("embed");
    const seen: SessionEvent[] = [];
    const unsubscribe = endpoint.subscribe(0, (event) => {
      seen.push(event);
    });

    await endpoint.request(req("session.create", { sessionId: "s1" }));
    await endpoint.request(
      req("turn.submit", { sessionId: "s1", text: "live" }, 2),
    );

    const delivered = await waitFor(seen, 3);
    unsubscribe();
    expect(delivered.map((e) => e.type)).toEqual([
      "session.created",
      "turn.accepted",
      "turn.completed",
    ]);
    await host.stop();
  });

  test("session.close removes the kernel session id and is idempotent", async () => {
    const { host, kernel } = makeHost();
    await host.start();
    const endpoint = host.endpointFor("embed");
    await endpoint.request(req("session.create", { sessionId: "s1" }));
    expect(kernel.sessionIds()).toEqual(["s1"]);

    const closed = await endpoint.request(
      req("session.close", { sessionId: "s1" }, 2),
    );
    expect(closed.error).toBeUndefined();
    expect(kernel.sessionIds()).toEqual([]);

    const again = await endpoint.request(
      req("session.close", { sessionId: "s1" }, 3),
    );
    expect(again.error).toBeUndefined();
    const unknown = await endpoint.request(
      req("session.close", { sessionId: "ghost" }, 4),
    );
    expect(unknown.error).toBeUndefined();
    await host.stop();
  });

  test("caller closeSession seam wins over the kernel default", async () => {
    const calls: string[] = [];
    const host = createKernelHost({
      runTurn: async () => {},
      closeSession: async ({ sessionId }) => {
        calls.push(sessionId);
      },
    });
    await host.start();
    const endpoint = host.endpointFor("embed");
    await endpoint.request(req("session.create", { sessionId: "s1" }));
    await endpoint.request(req("session.close", { sessionId: "s1" }, 2));
    expect(calls).toEqual(["s1"]);
    await host.stop();
  });
});
