import { describe, expect, test } from "bun:test";
import {
  createSessionLinks,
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
});
