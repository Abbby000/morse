import { describe, expect, test } from "bun:test";
import { createMorseAgent } from "./agent";
import type {
  EndpointInfo,
  KernelHost,
  SessionEndpoint,
  SessionEvent,
  SessionRequest,
  SessionResponse,
} from "./endpoint";
import { createEndpoint } from "./hosts";
import { openSession, SessionClosedError } from "./session";

class FakeEndpoint implements SessionEndpoint {
  readonly info: EndpointInfo & {
    readonly transport: "embed";
    readonly protocolVersion: string;
  } = {
    protocolVersion: "0.0.0-slice1",
    transport: "embed",
    capabilities: [],
  };

  readonly requests: SessionRequest[] = [];
  readonly sessionId = "session-1";
  unsubscribeCount = 0;
  lastFromSeq: number | null = null;
  submitError: Error | null = null;

  private readonly listeners = new Set<(event: SessionEvent) => void>();

  async request(req: SessionRequest): Promise<SessionResponse> {
    this.requests.push(req);
    const id = req.id ?? null;
    const sessionIdParam = req.params?.["sessionId"];
    const sessionId = typeof sessionIdParam === "string" ? sessionIdParam : "";
    if (req.method === "session.close") {
      return {
        jsonrpc: "2.0",
        id,
        result: { sessionId },
      };
    }
    switch (req.method) {
      case "session.create":
        return {
          jsonrpc: "2.0",
          id,
          result: { sessionId: this.sessionId, lastSeq: 0 },
        };
      case "turn.submit":
        if (this.submitError !== null) {
          throw this.submitError;
        }
        return {
          jsonrpc: "2.0",
          id,
          result: { sessionId },
        };
      default:
        return {
          jsonrpc: "2.0",
          id,
          error: {
            code: -32601,
            message: `Method not found: ${req.method}`,
          },
        };
    }
  }

  subscribe(
    fromSeq: number,
    onEvent: (event: SessionEvent) => void,
  ): () => void {
    this.lastFromSeq = fromSeq;
    this.listeners.add(onEvent);
    return () => {
      if (this.listeners.delete(onEvent)) {
        this.unsubscribeCount += 1;
      }
    };
  }

  emit(event: SessionEvent): void {
    for (const listener of [...this.listeners]) {
      listener(event);
    }
  }

  event(seq: number, type: string, sessionId = this.sessionId): SessionEvent {
    return {
      seq,
      sessionId,
      ts: "2026-12-09T00:00:00.000Z",
      type,
    };
  }

  closeRequestCount(): number {
    return this.requests.filter((r) => r.method === "session.close").length;
  }
}

function fakeAgent(fake: FakeEndpoint) {
  return createMorseAgent({
    createEndpoint: () => fake,
    tools: [{ name: "read" }, { name: "search" }],
  });
}

describe("openSession and send", () => {
  test("createMorseAgent plus openSession plus send reaches the fake endpoint", async () => {
    const fake = new FakeEndpoint();
    const agent = fakeAgent(fake);

    const session = await openSession(agent, {
      cwd: "/workspace",
      grants: ["session:write"],
    });
    await session.send("refactor src/foo.ts");

    expect(session.sessionId).toBe("session-1");
    expect(session.cwd).toBe("/workspace");
    expect(fake.requests).toEqual([
      {
        jsonrpc: "2.0",
        id: 1,
        method: "session.create",
        params: {
          cwd: "/workspace",
          grants: ["session:write"],
          tools: [{ name: "read" }, { name: "search" }],
        },
      },
      {
        jsonrpc: "2.0",
        id: 2,
        method: "turn.submit",
        params: { sessionId: "session-1", text: "refactor src/foo.ts" },
      },
    ]);

    await session.close();
  });

  test("send propagates an endpoint rejection without swallowing it", async () => {
    const fake = new FakeEndpoint();
    const failure = new Error("endpoint unavailable");
    fake.submitError = failure;
    const session = await openSession(fakeAgent(fake), {
      cwd: "/workspace",
      grants: [],
    });

    await expect(session.send("hello")).rejects.toBe(failure);

    await session.close();
  });

  test("openSession rejects an empty cwd", async () => {
    const fake = new FakeEndpoint();

    await expect(
      openSession(fakeAgent(fake), { cwd: "", grants: [] }),
    ).rejects.toThrow(TypeError);
    expect(fake.requests).toEqual([]);
  });
});

describe("session events", () => {
  test("events receives fake events and unsubscribe stops delivery", async () => {
    const fake = new FakeEndpoint();
    const session = await openSession(fakeAgent(fake), {
      cwd: "/workspace",
      grants: [],
    });
    const received: SessionEvent[] = [];
    const unsubscribe = session.events((event) => {
      received.push(event);
    });

    fake.emit(fake.event(1, "turn.started"));
    fake.emit(fake.event(2, "message.final", "other-session"));
    fake.emit(fake.event(3, "message.final"));

    expect(fake.lastFromSeq).toBe(0);
    expect(received).toEqual([
      fake.event(1, "turn.started"),
      fake.event(3, "message.final"),
    ]);

    unsubscribe();
    unsubscribe();
    expect(fake.unsubscribeCount).toBe(1);

    fake.emit(fake.event(4, "message.final"));
    expect(received).toHaveLength(2);

    await session.close();
  });

  test("a later subscription resumes from the highest seq seen", async () => {
    const fake = new FakeEndpoint();
    const session = await openSession(fakeAgent(fake), {
      cwd: "/workspace",
      grants: [],
    });
    const first = session.events(() => {});
    fake.emit(fake.event(7, "turn.started"));
    first();

    const second = session.events(() => {});
    expect(fake.lastFromSeq).toBe(7);
    second();

    await session.close();
  });
});

describe("session close", () => {
  test("close is idempotent across repeated and concurrent calls", async () => {
    const fake = new FakeEndpoint();
    const session = await openSession(fakeAgent(fake), {
      cwd: "/workspace",
      grants: [],
    });
    const received: SessionEvent[] = [];
    session.events((event) => {
      received.push(event);
    });

    await Promise.all([session.close(), session.close()]);
    await session.close();

    expect(fake.closeRequestCount()).toBe(1);
    expect(fake.unsubscribeCount).toBe(1);

    fake.emit(fake.event(9, "message.final"));
    expect(received).toEqual([]);

    await expect(session.send("late")).rejects.toBeInstanceOf(
      SessionClosedError,
    );
  });
});

describe("host builders and host injection", () => {
  test("createMorseAgent accepts an injected endpoint factory", async () => {
    const fake = new FakeEndpoint();

    const session = await openSession(
      createMorseAgent({ createEndpoint: () => fake }),
      { cwd: "/workspace", grants: [] },
    );
    expect(fake.requests[0]?.method).toBe("session.create");
    await session.close();
  });

  test("createMorseAgent accepts a KernelHost and createEndpoint delegates to it", async () => {
    const fake = new FakeEndpoint();
    const transports: string[] = [];
    const host: KernelHost = {
      async start() {
        return fake.info;
      },
      endpointFor(transport) {
        transports.push(transport);
        return fake;
      },
      sessionProtocol() {
        throw new Error("fake host has no session protocol");
      },
      async stop() {},
    };

    expect(createEndpoint(host)).toBe(fake);
    expect(createEndpoint(host, "local")).toBe(fake);

    const session = await openSession(
      createMorseAgent({ host, transport: "embed", tools: [{ name: "read" }] }),
      { cwd: "/workspace", grants: [] },
    );
    await session.send("hello");
    expect(transports).toEqual(["embed", "socket", "embed"]);
    expect(fake.requests[1]).toEqual({
      jsonrpc: "2.0",
      id: 2,
      method: "turn.submit",
      params: { sessionId: "session-1", text: "hello" },
    });

    await session.close();
    await host.stop();
  });

  test("createMorseAgent rejects a tool descriptor without a name", () => {
    const fake = new FakeEndpoint();

    expect(() =>
      createMorseAgent({
        createEndpoint: () => fake,
        tools: [{ name: "" }],
      }),
    ).toThrow(TypeError);
  });
});
