import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { formatCompare, modelFixture, runArm } from "./compare.ts";

test("the arms differ only by the projection and are stable run to run", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-compare-test-"));
  try {
    const world = modelFixture();
    const on = await runArm("on", world, workspace, 2);
    const off = await runArm("off", world, workspace, 2);

    expect(on.passed).toBe(2);
    expect(off.passed).toBe(2);
    expect(new Set(on.instructionChars).size).toBe(1);
    expect(new Set(off.instructionChars).size).toBe(1);
    expect(on.instructionChars[0]).toBeGreaterThan(
      off.instructionChars[0] ?? 0,
    );
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test("the report names both arms and the projection cost", () => {
  const text = formatCompare(
    { mode: "on", runs: 1, passed: 1, instructionChars: [110] },
    { mode: "off", runs: 1, passed: 1, instructionChars: [100] },
  );

  expect(text).toContain("ontology on");
  expect(text).toContain("ontology off");
  expect(text).toContain("10 chars per turn");
  expect(text).toContain("10.0 percent");
});
