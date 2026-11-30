import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkBoundaries } from "./check-boundaries";

function fixture(): { root: string; cleanup(): void } {
  const root = mkdtempSync(join(tmpdir(), "morse-boundaries-"));
  mkdirSync(join(root, "apps"), { recursive: true });
  mkdirSync(join(root, "packages/adapters"), { recursive: true });
  return {
    root,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

test("a package without a manifest rule fails closed", () => {
  const { root, cleanup } = fixture();
  try {
    const dir = join(root, "packages/mystery");
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({ name: "@morse/mystery" }),
    );
    writeFileSync(join(dir, "src/index.ts"), 'import "zod";\n');

    const violations = checkBoundaries(root);
    expect(violations).toContain(
      `packages/mystery: no boundary rule for "@morse/mystery"`,
    );
  } finally {
    cleanup();
  }
});

test("an app package without a manifest rule fails closed", () => {
  const { root, cleanup } = fixture();
  try {
    const dir = join(root, "apps/mystery");
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({ name: "@morse/mystery" }),
    );
    writeFileSync(join(dir, "src/index.ts"), 'import "zod";\n');

    const violations = checkBoundaries(root);
    expect(violations).toContain(
      `apps/mystery: no boundary rule for "@morse/mystery"`,
    );
  } finally {
    cleanup();
  }
});

test("a malformed package manifest fails closed", () => {
  const { root, cleanup } = fixture();
  try {
    const dir = join(root, "packages/broken");
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(join(dir, "package.json"), "{");
    writeFileSync(join(dir, "src/index.ts"), "export {};\n");

    const violations = checkBoundaries(root);
    expect(violations).toContain("packages/broken: unreadable package.json");
  } finally {
    cleanup();
  }
});

test("tests are checked and may import their own package", () => {
  const { root, cleanup } = fixture();
  try {
    const dir = join(root, "packages/ui");
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({ name: "@morse/ui" }),
    );
    writeFileSync(join(dir, "src/index.test.ts"), 'import "@morse/ui";\n');

    expect(checkBoundaries(root)).toEqual([]);
  } finally {
    cleanup();
  }
});

test("a forbidden import in a test still reports the boundary", () => {
  const { root, cleanup } = fixture();
  try {
    const dir = join(root, "packages/ui");
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({ name: "@morse/ui" }),
    );
    writeFileSync(join(dir, "src/index.test.ts"), 'import "zod";\n');

    const violations = checkBoundaries(root);
    expect(
      violations.some((line) => line.includes('may not import "zod"')),
    ).toBe(true);
  } finally {
    cleanup();
  }
});

test("a known package with a forbidden import reports the boundary", () => {
  const { root, cleanup } = fixture();
  try {
    const dir = join(root, "packages/ui");
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({ name: "@morse/ui" }),
    );
    writeFileSync(join(dir, "src/index.ts"), 'import "zod";\n');

    const violations = checkBoundaries(root);
    expect(
      violations.some((line) => line.includes('may not import "zod"')),
    ).toBe(true);
  } finally {
    cleanup();
  }
});
