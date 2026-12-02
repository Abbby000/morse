import { expect, test } from "bun:test";

test("stack verifier agrees with the manifest and installed reality", () => {
  const result = Bun.spawnSync({
    cmd: ["bun", "run", "scripts/verify-stack.ts", "--json"],
    stdout: "pipe",
    stderr: "pipe",
  });
  const body = new TextDecoder().decode(result.stdout);
  expect(result.exitCode).toBe(0);
  expect(JSON.parse(body).ok).toBe(true);
});
