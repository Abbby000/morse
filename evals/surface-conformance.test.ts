import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import {
  createFakeSurface,
  resolveSurface,
  SurfaceNotImplementedError,
} from "./surface-harness";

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
