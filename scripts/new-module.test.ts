import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "bun:test";
import {
  camelCase,
  isKebabSegment,
  moduleFiles,
  pascalCase,
  scaffold,
  upsertModule,
} from "./new-module";

test("segment validation accepts kebab-case only", () => {
  expect(isKebabSegment("rate-limit")).toBe(true);
  expect(isKebabSegment("agent")).toBe(true);
  expect(isKebabSegment("RateLimit")).toBe(false);
  expect(isKebabSegment("rate_limit")).toBe(false);
  expect(isKebabSegment("rate--limit")).toBe(false);
});

test("case conversion handles multi-segment names", () => {
  expect(pascalCase("rate-limit-now")).toBe("RateLimitNow");
  expect(camelCase("rate-limit-now")).toBe("rateLimitNow");
  expect(camelCase("agent")).toBe("agent");
});

test("moduleFiles emits source, test, and README in repo shape", () => {
  const files = moduleFiles("packages/core/src/agent", "rate-limit", {
    purpose: "Rate-limit tool calls per run.",
  });
  expect([...files.keys()]).toEqual([
    "packages/core/src/agent/rate-limit.ts",
    "packages/core/src/agent/rate-limit.test.ts",
    "packages/core/src/agent/README.md",
  ]);
  const source = files.get("packages/core/src/agent/rate-limit.ts") ?? "";
  expect(source).toContain("export function rateLimit(");
  expect(source).not.toContain(": any");
  expect(source).not.toContain("TODO");
});

test("upsertModule creates sorted entries and merges into existing ones", () => {
  const manifest = {
    version: 1,
    modules: [{ directory: "packages/core/src/zeta", files: ["z.ts"], rule: "z" }],
  };
  const created = upsertModule(manifest, "packages/core/src/agent", ["a.ts"], "r");
  const modules = (created as { modules: { directory: string }[] }).modules;
  expect(modules.map((entry) => entry.directory)).toEqual([
    "packages/core/src/agent",
    "packages/core/src/zeta",
  ]);
  const merged = upsertModule(created, "packages/core/src/agent", ["b.ts", "a.ts"], "r");
  const mergedEntry = (
    merged as { modules: { directory: string; files: string[] }[] }
  ).modules.find((entry) => entry.directory === "packages/core/src/agent");
  expect(mergedEntry?.files).toEqual(["a.ts", "b.ts"]);
});

test("scaffold writes files and the manifest entry; re-run refuses", () => {
  const root = mkdtempSync(join(tmpdir(), "morse-scaffold-"));
  writeFileSync(
    join(root, "modules.json"),
    `${JSON.stringify({ version: 1, modules: [] }, null, 2)}\n`,
  );
  const result = scaffold(root, "packages/core/src/agent/rate-limit", {
    purpose: "Rate-limit tool calls per run.",
    rule: "Core owns per-run rate limits.",
  });
  expect(result.dryRun).toBe(false);
  expect(existsSync(join(root, "packages/core/src/agent/rate-limit.ts"))).toBe(
    true,
  );
  expect(
    existsSync(join(root, "packages/core/src/agent/rate-limit.test.ts")),
  ).toBe(true);
  const manifest: unknown = JSON.parse(
    readFileSync(join(root, "modules.json"), "utf8"),
  );
  expect(JSON.stringify(manifest)).toContain("packages/core/src/agent");
  expect(() =>
    scaffold(root, "packages/core/src/agent/rate-limit", {}),
  ).toThrow(/already exists|already listed/);
});

test("scaffold into a listed directory appends and keeps its README", () => {
  const root = mkdtempSync(join(tmpdir(), "morse-scaffold-existing-"));
  const dir = join(root, "packages/core/src/agent");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "README.md"), "# agent\n\nsentinel\n");
  writeFileSync(
    join(root, "modules.json"),
    `${JSON.stringify(
      {
        version: 1,
        modules: [
          {
            directory: "packages/core/src/agent",
            files: ["agent.ts"],
            rule: "Core owns the agent loop.",
          },
        ],
      },
      null,
      2,
    )}\n`,
  );
  scaffold(root, "packages/core/src/agent/rate-limit", {
    purpose: "Rate-limit tool calls per run.",
  });
  expect(readFileSync(join(dir, "README.md"), "utf8")).toContain("sentinel");
  expect(existsSync(join(dir, "rate-limit.ts"))).toBe(true);
  const manifest: unknown = JSON.parse(
    readFileSync(join(root, "modules.json"), "utf8"),
  );
  expect(JSON.stringify(manifest)).toContain('"rate-limit.ts"');
});

test("scaffold dry-run writes nothing", () => {
  const root = mkdtempSync(join(tmpdir(), "morse-scaffold-dry-"));
  writeFileSync(
    join(root, "modules.json"),
    `${JSON.stringify({ version: 1, modules: [] }, null, 2)}\n`,
  );
  const result = scaffold(root, "apps/cli/src/models/catalog", {
    dryRun: true,
  });
  expect(result.dryRun).toBe(true);
  expect(existsSync(join(root, "apps/cli/src/models/catalog.ts"))).toBe(false);
});
