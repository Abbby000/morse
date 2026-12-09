import { describe, expect, test } from "bun:test";
import { fileEntityId } from "../ontology/ids";
import { createWorldModel } from "../ontology/world-model";
import type { SessionEvent, SessionRequest, SessionResponse } from "./session";
import {
  createSessionLinks,
  delegateToChild,
  queryBorrowedWorld,
  tapSessionEvents,
  LINK_GRANT_CEILINGS,
  type SessionLink,
  type SessionLinkEvent,
  type SessionLinkEventKind,
  type SessionLinkGrants,
  type SessionLinkMode,
  type SessionLinks,
} from "./session-links";

function collect() {
  const events: SessionLinkEvent[] = [];
  return {
    events,
    links: createSessionLinks({
      onEvent: (event) => {
        events.push(event);
      },
      now: () => "2026-12-09T00:00:00.000Z",
    }),
  };
}

describe("createSessionLinks", () => {
  test("tap defaults to read-stream grants and allows only session:read", () => {
    const { links, events } = collect();
    const mode: SessionLinkMode = "tap";
    const link: SessionLink = links.grant({
      mode,
      parentSessionId: "parent",
      childSessionId: "target",
    });
    expect(link.grants).toEqual(["session:read"]);
    expect(links.allows(link.id, "session:read")).toBe(true);
    expect(links.allows(link.id, "session:write")).toBe(false);
    expect(events.map((e) => e.kind)).toEqual(["link.created"]);
    const eventKinds: SessionLinkEventKind[] = events.map((e) => e.kind);
    expect(eventKinds).toContain("link.created");
  });

  test("grants above the mode ceiling are rejected at grant time", () => {
    const { links } = collect();
    expect(() =>
      links.grant({
        mode: "tap",
        parentSessionId: "p",
        childSessionId: "t",
        grants: ["session:write"],
      }),
    ).toThrow("exceeds the tap ceiling");
    expect(() =>
      links.grant({
        mode: "delegate",
        parentSessionId: "p",
        grants: ["admin"],
      }),
    ).toThrow("exceeds the delegate ceiling");
    expect(LINK_GRANT_CEILINGS.delegate).toEqual([
      "session:read",
      "session:write",
    ]);
    const ceilings: SessionLinkGrants = LINK_GRANT_CEILINGS;
    expect(ceilings.tap).toEqual(["session:read"]);
  });

  test("tap and borrow require a target session", () => {
    const { links } = collect();
    expect(() =>
      links.grant({ mode: "borrow", parentSessionId: "p" }),
    ).toThrow("borrow link requires a childSessionId");
  });

  test("revocation is immediate and retained on the record", () => {
    const { links, events } = collect();
    const link = links.grant({
      mode: "borrow",
      parentSessionId: "parent",
      childSessionId: "target",
    });
    expect(links.revoke(link.id)).toBe(true);
    expect(links.allows(link.id, "session:read")).toBe(false);
    expect(links.revoke(link.id)).toBe(false);
    expect(links.get(link.id)?.revokedAt).toBe("2026-12-09T00:00:00.000Z");
    expect(links.listFor("parent")).toEqual([]);
    expect(events.map((e) => e.kind)).toEqual([
      "link.created",
      "link.revoked",
    ]);
  });

  test("delegate lifecycle: grant, markDelegated once, presence changes emit", () => {
    const { links, events } = collect();
    const link = links.grant({ mode: "delegate", parentSessionId: "parent" });
    expect(link.childSessionId).toBeUndefined();
    expect(links.markDelegated(link.id, "child-1")).toBe(true);
    expect(links.get(link.id)?.childSessionId).toBe("child-1");
    expect(links.markDelegated(link.id, "child-2")).toBe(false);

    const tap = links.grant({
      mode: "tap",
      parentSessionId: "parent",
      childSessionId: "target",
    });
    expect(links.markDelegated(tap.id, "child-3")).toBe(false);

    expect(links.setPresence(link.id, true)).toBe(true);
    expect(links.setPresence(link.id, true)).toBe(true);
    expect(links.setPresence("nope", true)).toBe(false);
    expect(events.filter((e) => e.kind === "link.presence")).toHaveLength(1);
    expect(events.map((e) => e.kind)).toContain("link.delegated");
  });

  test("listFor returns only active links of the parent", () => {
    const { links } = collect();
    const registry: SessionLinks = links;
    registry.grant({
      mode: "tap",
      parentSessionId: "p1",
      childSessionId: "t",
    });
    const second = registry.grant({
      mode: "tap",
      parentSessionId: "p1",
      childSessionId: "t2",
    });
    registry.grant({
      mode: "tap",
      parentSessionId: "p2",
      childSessionId: "t3",
    });
    registry.revoke(second.id);
    expect(registry.listFor("p1")).toHaveLength(1);
    expect(registry.listFor("p2")).toHaveLength(1);
  });

  const ev = (
    seq: number,
    sessionId: string,
    type: SessionEvent["type"] = "turn.accepted",
  ): SessionEvent => ({
    seq,
    sessionId,
    ts: "2026-12-09T00:00:00.000Z",
    type,
  });

  test("tap yields only the target session's events", async () => {
    const { links } = collect();
    const tap = links.grant({
      mode: "tap",
      parentSessionId: "parent",
      childSessionId: "target",
    });
    const handler = {
      eventsFrom: async function* () {
        yield ev(1, "other");
        yield ev(2, "target");
        yield ev(3, "other");
        yield ev(4, "target", "turn.completed");
      },
    };
    const seen: SessionEvent[] = [];
    for await (const event of tapSessionEvents(handler, links, tap.id)) {
      seen.push(event);
    }
    expect(seen.map((e) => e.seq)).toEqual([2, 4]);
  });

  test("tap ends when the link is revoked mid-stream", async () => {
    const { links } = collect();
    const tap = links.grant({
      mode: "tap",
      parentSessionId: "parent",
      childSessionId: "target",
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const handler = {
      eventsFrom: async function* () {
        yield ev(1, "target");
        await gate;
        yield ev(2, "target");
      },
    };
    const iterator = tapSessionEvents(handler, links, tap.id)[
      Symbol.asyncIterator
    ]();
    expect((await iterator.next()).value?.seq).toBe(1);
    links.revoke(tap.id);
    release();
    expect((await iterator.next()).done).toBe(true);
  });

  test("tap on an unknown link yields nothing", async () => {
    const { links } = collect();
    const handler = {
      eventsFrom: async function* () {
        yield ev(1, "target");
      },
    };
    const seen: SessionEvent[] = [];
    for await (const event of tapSessionEvents(handler, links, "nope")) {
      seen.push(event);
    }
    expect(seen).toEqual([]);
  });

  test("borrow projects the child world model under budget", () => {
    const { links } = collect();
    const borrow = links.grant({
      mode: "borrow",
      parentSessionId: "parent",
      childSessionId: "child",
    });
    const model = createWorldModel();
    model.addEntity({
      id: fileEntityId("src/a.ts")!,
      type: "File",
      props: { path: "src/a.ts", hash: "abc" },
      provenance: { source: "read tool", trust: "tool-data" },
    });
    const projection = queryBorrowedWorld(links, borrow.id, {
      worldFor: (sessionId) => (sessionId === "child" ? model : undefined),
      budgetTokens: 1000,
    });
    expect(projection?.spans).toHaveLength(1);
    expect(projection?.spans[0]?.instruction).toBe(false);
    expect(projection?.text).toContain("File src/a.ts");
  });

  test("borrow rejects non-borrow links and missing worlds return undefined", () => {
    const { links } = collect();
    const tap = links.grant({
      mode: "tap",
      parentSessionId: "parent",
      childSessionId: "target",
    });
    expect(() =>
      queryBorrowedWorld(links, tap.id, {
        worldFor: () => undefined,
        budgetTokens: 100,
      }),
    ).toThrow("does not allow borrow");

    const borrow = links.grant({
      mode: "borrow",
      parentSessionId: "parent",
      childSessionId: "child",
    });
    expect(
      queryBorrowedWorld(links, borrow.id, {
        worldFor: () => undefined,
        budgetTokens: 100,
      }),
    ).toBeUndefined();
  });

  test("delegateToChild forks, records delegation, and submits to the child", async () => {
    const { links } = collect();
    const delegate = links.grant({
      mode: "delegate",
      parentSessionId: "parent",
    });
    const calls: string[] = [];
    const handler = {
      dispatch: async (request: SessionRequest): Promise<SessionResponse> => {
        calls.push(request.method);
        const params = (request.params ?? {}) as Record<string, unknown>;
        return {
          jsonrpc: "2.0",
          id: request.id ?? null,
          result: { sessionId: params["sessionId"] },
        };
      },
    };
    const outcome = await delegateToChild(
      handler,
      links,
      delegate.id,
      "child-1",
      "do the thing",
    );
    expect(calls).toEqual(["session.fork", "turn.submit"]);
    expect(outcome.parentSessionId).toBe("parent");
    expect(outcome.childSessionId).toBe("child-1");
    expect(outcome.response.result).toMatchObject({
      sessionId: "child-1",
    });
    expect(links.get(delegate.id)?.childSessionId).toBe("child-1");

    await expect(
      delegateToChild(handler, links, delegate.id, "child-2", "again"),
    ).rejects.toThrow("already has a child session");
    expect(calls).toEqual(["session.fork", "turn.submit"]);
  });

  test("delegateToChild refuses tap links and fork failures leave no child", async () => {
    const { links } = collect();
    const tap = links.grant({
      mode: "tap",
      parentSessionId: "parent",
      childSessionId: "target",
    });
    const okHandler = {
      dispatch: async (): Promise<SessionResponse> => ({
        jsonrpc: "2.0",
        id: 1,
        result: {},
      }),
    };
    await expect(
      delegateToChild(okHandler, links, tap.id, "child", "x"),
    ).rejects.toThrow("is not a delegate link");

    const delegate = links.grant({
      mode: "delegate",
      parentSessionId: "parent",
    });
    const failingHandler = {
      dispatch: async (): Promise<SessionResponse> => ({
        jsonrpc: "2.0",
        id: 1,
        error: { code: -32004, message: "session not found: parent" },
      }),
    };
    await expect(
      delegateToChild(failingHandler, links, delegate.id, "child", "x"),
    ).rejects.toThrow("delegate fork failed");
    expect(links.get(delegate.id)?.childSessionId).toBeUndefined();
  });
});
