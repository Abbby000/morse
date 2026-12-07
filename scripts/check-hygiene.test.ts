import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "bun:test";
import {
  commentViolations,
  excessViolations,
  FLAT_DIR_CAP,
  layoutViolations,
  neatViolations,
  structureViolations,
  typedViolations,
  type HygieneViolation,
} from "./check-hygiene";

const prod = "packages/core/src/agent/agent.ts";
const testFile = "packages/core/src/agent/agent.test.ts";

test("production code rejects bare any, casts, and ts directives", () => {
  const source = [
    "const a: any = 1;",
    "const b = value as any;",
    "const c = value as unknown as Thing;",
    "// @ts-ignore -- probe",
    "const d: Thing[] = [];",
  ].join("\n");
  const messages = typedViolations(source, prod).map((v) => v.message);
  expect(messages.some((m) => m.includes("bare `any`"))).toBe(true);
  expect(messages.some((m) => m.includes("`as any`"))).toBe(true);
  expect(messages.some((m) => m.includes("double cast"))).toBe(true);
  expect(messages.some((m) => m.includes("@ts-ignore"))).toBe(true);
  expect(messages.length).toBe(4);
});

test("tests may cast with as any but never bare any or directives", () => {
  const source = [
    "const b = value as any;",
    "const a: any = 1;",
    "// @ts-nocheck",
  ].join("\n");
  const messages = typedViolations(source, testFile).map((v) => v.message);
  expect(messages.some((m) => m.includes("`as any`"))).toBe(false);
  expect(messages.some((m) => m.includes("bare `any`"))).toBe(true);
  expect(messages.some((m) => m.includes("@ts-nocheck"))).toBe(true);
});

test("strings and comment prose never false-positive the typed scan", () => {
  const source = [
    'const label = "total: any string parses";',
    "// The parser is pure and total: any string parses.",
    "const note = `value as any cost`;",
    "export const parse = (input: string): string => input;",
  ].join("\n");
  expect(typedViolations(source, prod)).toEqual([]);
  expect(commentViolations(source, prod)).toEqual([]);
});

test("template expressions are code, literal text is not", () => {
  const source = "const s = `${value as any}`;";
  expect(typedViolations(source, prod)).toHaveLength(1);
  expect(typedViolations("const s = `plain text`;", prod)).toEqual([]);
});

test("a type-parameter constraint may say extends any[]", () => {
  const source = "type Row<P extends any[]> = P extends any[] ? P : never;";
  expect(typedViolations(source, prod)).toEqual([]);
  expect(typedViolations("const rows: any[] = [];", prod)).toHaveLength(1);
});

test("record and generic any are caught", () => {
  const source = [
    "type M = Record<string, any>;",
    "type F = Map<any, string>;",
  ].join("\n");
  expect(typedViolations(source, prod)).toHaveLength(2);
});

test("generic as casts fail in prod; as const, aliases, and the hatch pass", () => {
  const source = [
    "const a = value as ModelInfo;",
    "const b = value as const;",
    'import { thing as renamed } from "./thing";',
    "export { a as result };",
    "import {",
    "  alpha as beta,",
    '} from "./mod";',
    "const c = raw as Config; // typed-ok: validated by parseConfig above",
  ].join("\n");
  const violations = typedViolations(source, prod);
  expect(violations.map((v) => v.line)).toEqual([1]);
  expect(violations[0]?.message).toContain("unvalidated `as` cast");
  expect(typedViolations("const a = value as ModelInfo;", testFile)).toEqual(
    [],
  );
});

test("non-null assertions fail in prod; negation and !== pass", () => {
  const source = [
    "const a = maybe!;",
    "if (!ready) return finish();",
    "const same = left !== right;",
    "values[i]!;",
    "const b = other!; // typed-ok: guarded by the check above",
  ].join("\n");
  const violations = typedViolations(source, prod);
  expect(violations.map((v) => v.line)).toEqual([1, 4]);
  expect(violations[0]?.message).toContain("non-null assertion");
  expect(typedViolations("const a = maybe!;", testFile)).toEqual([]);
});

test("console, debugger, silent catch, and unowned TODO fail in prod source", () => {
  const source = [
    'console.log("hi");',
    "debugger;",
    "try { work(); } catch {}",
    "try { work(); } catch { /* safe: best effort only */ }",
    "// TODO: clean this up later",
    "// TODO(agent): split by responsibility",
  ].join("\n");
  const violations = neatViolations(source, prod);
  expect(violations.map((v) => v.line)).toEqual([1, 2, 3, 5]);
  expect(violations.every((v) => v.rule === "neat")).toBe(true);
  expect(neatViolations('console.log("hi");', "scripts/probe.ts")).toEqual([]);
  expect(neatViolations(source, testFile).map((v) => v.line)).toEqual([5]);
});

test("file names must be kebab-case", () => {
  const manifest = [
    { directory: "packages/core/src/agent", files: ["agent.ts"] },
  ];
  const code = "export const x = 1;\n";
  const messages = structureViolations(
    "packages/core/src/agent/BadName.ts",
    code,
    manifest,
  ).map((v) => v.message);
  expect(messages.join(" ")).toContain("not kebab-case");
  expect(
    structureViolations("packages/core/src/agent/good-name.ts", code, []),
  ).toEqual([]);
});

test("ai attribution, self-reference, banners, and emoji fail in comments", () => {
  const source = [
    "// ----------------------------------------",
    "// Generated by ChatGPT - do not edit",
    "// As an AI language model I would add a helper here",
    "// done 🎉",
    "// Advance the cursor one step.",
  ].join("\n");
  const violations = commentViolations(source, prod);
  expect(violations.map((v) => v.line)).toEqual([1, 2, 3, 4]);
  expect(violations.every((v) => v.rule === "ai-comment")).toBe(true);
});

test("ordinary why-comments pass", () => {
  const source = [
    "/** Advance the cursor. Closes any construct left open at EOF. */",
    "// A test may import its own package by name.",
  ].join("\n");
  expect(commentViolations(source, prod)).toEqual([]);
});

test("structure rejects generic names, strays, empty files, unlisted files", () => {
  const manifest = [
    { directory: "packages/core/src/agent", files: ["agent.ts", "index.ts"] },
  ];
  const code = "export const x = 1;\n";
  const rules = (path: string, source = code) =>
    structureViolations(path, source, manifest).map((v) => v.message);
  expect(rules("packages/core/src/agent/utils.ts").join(" ")).toContain(
    "generic file name",
  );
  expect(rules("packages/core/src/agent/agent copy.ts").join(" ")).toContain(
    "copy/backup",
  );
  expect(rules("stray.ts").join(" ")).toContain("outside a package");
  expect(
    rules("packages/core/src/agent/ghost.ts", "// nothing yet\n").join(" "),
  ).toContain("empty or comment-only");
  expect(rules("packages/core/src/agent/plan.ts").join(" ")).toContain(
    "not listed in modules.json",
  );
  expect(
    structureViolations("scripts/check-hygiene.ts", code, manifest),
  ).toEqual([]);
  expect(
    structureViolations("packages/core/src/agent/agent.ts", code, manifest),
  ).toEqual([]);
  expect(
    structureViolations(
      "packages/core/src/agent/agent.test.ts",
      code,
      manifest,
    ),
  ).toEqual([]);
});

test("path segments must be lowercase without spaces", () => {
  const code = "export const x = 1;\n";
  const messages = (path: string) =>
    structureViolations(path, code, []).map((v) => v.message);
  expect(
    messages("packages/core/src/Architecture/agent.ts").join(" "),
  ).toContain("must be lowercase without spaces");
  expect(messages("packages/core/src/agent/has space.ts").join(" ")).toContain(
    "must be lowercase without spaces",
  );
  expect(
    structureViolations("packages/ui/src/layout/text.ts", code, []),
  ).toEqual([]);
});

test("the pre-restructure flat layout fails the flat-directory cap", () => {
  const root = mkdtempSync(join(tmpdir(), "morse-hygiene-"));
  // 25 production files in one flat src/ directory: the shape the
  // pre-restructure apps/cli/src root had before models/, classic/,
  // and connect/ grouping.
  const flat = "packages/core/src/flatold";
  mkdirSync(join(root, flat), { recursive: true });
  for (let i = 0; i < FLAT_DIR_CAP + 5; i++) {
    writeFileSync(join(root, flat, `file-${i}.ts`), "export const x = 1;\n");
  }
  const violations = layoutViolations(root, [`${flat}/file-0.ts`], []);
  expect(violations).toHaveLength(1);
  expect(violations[0]?.rule).toBe("flat-cap");
  expect(violations[0]?.message).toContain(`cap ${FLAT_DIR_CAP}`);
  // A directory exactly at the cap passes.
  const atCap = "packages/core/src/atcap";
  mkdirSync(join(root, atCap), { recursive: true });
  for (let i = 0; i < FLAT_DIR_CAP; i++) {
    writeFileSync(join(root, atCap, `file-${i}.ts`), "export const x = 1;\n");
  }
  expect(layoutViolations(root, [`${atCap}/file-0.ts`], [])).toEqual([]);
  // A manifest-listed directory is governed by modules.json, not the cap.
  expect(
    layoutViolations(
      root,
      [`${flat}/file-0.ts`],
      [{ directory: flat, files: [] }],
    ),
  ).toEqual([]);
});

test("excessViolations grandfathers recorded counts and surfaces growth", () => {
  const violation = (line: number): HygieneViolation => ({
    path: "packages/core/src/example.ts",
    line,
    rule: "typed",
    message: "cast",
  });
  const found = [violation(3), violation(7), violation(11)];
  const other: HygieneViolation = {
    path: "packages/core/src/other.ts",
    line: 1,
    rule: "neat",
    message: "console",
  };
  const baseline = { "packages/core/src/example.ts|typed": 2 };
  expect(excessViolations([...found, other], baseline)).toEqual([
    violation(11),
    other,
  ]);
  expect(excessViolations(found.slice(0, 2), baseline)).toEqual([]);
});
