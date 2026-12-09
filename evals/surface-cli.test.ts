import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const entry = join(import.meta.dir, "..", "apps", "cli", "src", "main.ts");

type SurfaceResponse = {
  jsonrpc: string;
  id: string | number | null;
  result?: {
    accepted: boolean;
    profile?: { protocolVersion: string };
  };
  error?: { code: number; message: string };
};

function runSurfaceCli(
  surface: string,
  frame: Record<string, unknown>,
): { status: number; response: SurfaceResponse | null; stderr: string } {
  const run = spawnSync(process.execPath, [entry, "--surface", surface], {
    encoding: "utf8",
    input: `${JSON.stringify(frame)}\n`,
    timeout: 15_000,
  });
  const firstLine = (run.stdout ?? "").trim().split("\n")[0] ?? "";
  return {
    status: run.status ?? -1,
    response:
      firstLine === "" ? null : (JSON.parse(firstLine) as SurfaceResponse),
    stderr: run.stderr ?? "",
  };
}

function handshakeFrame(protocolVersion: string): Record<string, unknown> {
  return {
    jsonrpc: "2.0",
    method: "rpc.handshake",
    params: {
      protocolVersion,
      approve: "sync",
      policyCeiling: "apply",
    },
    id: 7,
  };
}

describe("real CLI surface conformance", () => {
  test("a compatible profile is accepted over stdio", () => {
    const run = runSurfaceCli("cli", handshakeFrame("1.0.0"));
    expect(run.status).toBe(0);
    expect(run.response?.jsonrpc).toBe("2.0");
    expect(run.response?.id).toBe(7);
    expect(run.response?.result?.accepted).toBe(true);
    expect(run.response?.result?.profile?.protocolVersion).toBe("1.0.0");
    expect(run.response?.error).toBeUndefined();
  });

  test("an incompatible version is refused over stdio", () => {
    const run = runSurfaceCli("cli", handshakeFrame("2.0.0"));
    expect(run.status).toBe(1);
    expect(run.response?.id).toBe(7);
    expect(run.response?.result).toBeUndefined();
    expect(run.response?.error?.code).toBe(-32001);
    expect(run.response?.error?.message).toContain("incompatible");
  });

  test("the terminal alias resolves to the same handshake", () => {
    const run = runSurfaceCli("terminal", handshakeFrame("1.0.0"));
    expect(run.status).toBe(0);
    expect(run.response?.result?.accepted).toBe(true);
  });

  test("the web selector is stubbed red in the real CLI", () => {
    const run = runSurfaceCli("web", handshakeFrame("1.0.0"));
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("not implemented");
  });
});
