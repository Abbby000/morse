import { describe, expect, test, afterEach } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkPackEvals, declaredPackName } from "./check-pack-evals.ts";

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

type FixturePack = { readonly content: string; readonly test?: string };

/**
 * Build temp packs and evals trees. `packs` maps a file stem to its
 * pack source and optional sibling test source. `evals` maps a path
 * relative to the evals root to its source.
 */
function fixture(
  packs: Record<string, FixturePack>,
  evals: Record<string, string>,
): { packsDir: string; evalsDir: string } {
  const root = mkdtempSync(join(tmpdir(), "pack-evals-"));
  roots.push(root);
  const packsDir = join(root, "packs");
  const evalsDir = join(root, "evals");
  mkdirSync(packsDir, { recursive: true });
  mkdirSync(evalsDir, { recursive: true });
  for (const [stem, pack] of Object.entries(packs)) {
    writeFileSync(join(packsDir, `${stem}.ts`), pack.content);
    if (pack.test !== undefined) {
      writeFileSync(join(packsDir, `${stem}.test.ts`), pack.test);
    }
  }
  for (const [relative, content] of Object.entries(evals)) {
    const path = join(evalsDir, relative);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, content);
  }
  return { packsDir, evalsDir };
}

const packSource = (name: string) =>
  `export const PACK = { name: "${name}", entityTypes: [] };\n`;
const testSource = `import { test } from "bun:test";\ntest("pack", () => {});\n`;

describe("checkPackEvals", () => {
  test("passes when a pack has a test file and an eval mention", () => {
    const { packsDir, evalsDir } = fixture(
      { alpha: { content: packSource("alpha"), test: testSource } },
      { "tasks/alpha.ts": `export const task = "run alpha pack";\n` },
    );
    expect(checkPackEvals(packsDir, evalsDir)).toEqual([]);
  });

  test("fails a pack without an eval task", () => {
    const { packsDir, evalsDir } = fixture(
      { beta: { content: packSource("beta"), test: testSource } },
      { "tasks/smoke.ts": `export const task = "unrelated";\n` },
    );
    const violations = checkPackEvals(packsDir, evalsDir);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("beta");
    expect(violations[0]).toContain("no eval task mentions");
  });

  test("fails a pack without a test file", () => {
    const { packsDir, evalsDir } = fixture(
      { gamma: { content: packSource("gamma") } },
      { "tasks/gamma.ts": `export const task = "gamma";\n` },
    );
    const violations = checkPackEvals(packsDir, evalsDir);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("missing test file gamma.test.ts");
  });

  test("fails a test file that declares no test", () => {
    const { packsDir, evalsDir } = fixture(
      {
        delta: {
          content: packSource("delta"),
          test: "export {};\n",
        },
      },
      { "tasks/delta.ts": `export const task = "delta";\n` },
    );
    const violations = checkPackEvals(packsDir, evalsDir);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("declares no test");
  });

  test("ignores index and test files as packs", () => {
    const { packsDir, evalsDir } = fixture(
      {
        alpha: { content: packSource("alpha"), test: testSource },
        index: { content: packSource("index") },
      },
      { "tasks/alpha.ts": `export const task = "alpha";\n` },
    );
    expect(checkPackEvals(packsDir, evalsDir)).toEqual([]);
  });

  test("accepts a mention of the file stem when the declared name differs", () => {
    const { packsDir, evalsDir } = fixture(
      { widget: { content: packSource("fancy-widget"), test: testSource } },
      { "tasks/widget.ts": `export const task = "widget";\n` },
    );
    expect(checkPackEvals(packsDir, evalsDir)).toEqual([]);
  });

  test("reports an unreadable test file through the injected readFile", () => {
    const { packsDir, evalsDir } = fixture(
      { alpha: { content: packSource("alpha"), test: testSource } },
      { "tasks/alpha.ts": `export const task = "alpha";\n` },
    );
    const violations = checkPackEvals(packsDir, evalsDir, (path) =>
      path.endsWith("alpha.test.ts") ? null : readFileSync(path, "utf8"),
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("could not read test file");
  });

  test("reports a missing packs directory", () => {
    const { evalsDir } = fixture({}, {});
    const violations = checkPackEvals(
      join(evalsDir, "does-not-exist"),
      evalsDir,
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("packs directory not readable");
  });
});

describe("declaredPackName", () => {
  test("reads the declared name from pack source", () => {
    expect(declaredPackName(packSource("code-workspace"), "fallback")).toBe(
      "code-workspace",
    );
  });

  test("falls back to the file stem when no name is declared", () => {
    expect(declaredPackName("export const PACK = {};\n", "core")).toBe("core");
  });
});
