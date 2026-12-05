import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { createFakeSurface } from "./surface-harness";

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

  test("the harness speaks only the public protocol", () => {
    const source = readFileSync(
      join(import.meta.dir, "surface-harness.ts"),
      "utf8",
    );
    expect(source).not.toMatch(/@morse\/core\//);
    expect(source).not.toMatch(/internal\//);
  });
});
