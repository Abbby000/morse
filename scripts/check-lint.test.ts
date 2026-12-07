import { expect, test } from "bun:test";
import { disableViolations, lintCounts, parseOxlintReport } from "./check-lint";

const prod = "packages/core/src/example.ts";

test("a scoped disable with a reason passes", () => {
  const source =
    "// eslint-disable-next-line no-console -- operator CLI entry point\nconsole.log(1);";
  expect(disableViolations(source, prod)).toEqual([]);
});

test("a blanket disable fails even with a reason", () => {
  const source = "// eslint-disable -- turn everything off for now\nfoo();";
  const violations = disableViolations(source, prod);
  expect(violations).toHaveLength(1);
  expect(violations[0]).toContain("blanket");
});

test("a scoped disable without a reason fails", () => {
  const source = "// eslint-disable-next-line no-console\nconsole.log(1);";
  const violations = disableViolations(source, prod);
  expect(violations).toHaveLength(1);
  expect(violations[0]).toContain("reason");
});

test("a disable with a short reason fails", () => {
  const source = "// eslint-disable-next-line no-console -- lazy\nfoo();";
  expect(disableViolations(source, prod)).toHaveLength(1);
});

test("a malformed rule list fails", () => {
  const source =
    "// eslint-disable-next-line no console -- spaced rule name\nfoo();";
  const violations = disableViolations(source, prod);
  expect(violations).toHaveLength(1);
  expect(violations[0]).toContain("malformed");
});

test("a trailing disable with a reason passes", () => {
  const source =
    "console.log(1); // eslint-disable-line no-console -- operator CLI entry point";
  expect(disableViolations(source, prod)).toEqual([]);
});

test("the marker inside a string literal is not a directive", () => {
  const source = 'const label = "eslint-disable-next-line no-console";';
  expect(disableViolations(source, prod)).toEqual([]);
});

test("lintCounts buckets by file and rule and hard-fails null rules", () => {
  const results = [
    {
      relativePath: "packages/core/src/example.ts",
      messages: [
        { ruleId: "eqeqeq", line: 3, message: "eq" },
        { ruleId: "eqeqeq", line: 4, message: "eq again" },
        { ruleId: null, line: 9, message: "Unused directive" },
      ],
    },
    {
      relativePath: "apps/cli/src/other.ts",
      messages: [{ ruleId: "no-var", line: 1, message: "var" }],
    },
  ] as const;
  const tracked = lintCounts(
    results,
    new Set(["packages/core/src/example.ts"]),
  );
  expect(tracked.counts).toEqual({ "packages/core/src/example.ts|eqeqeq": 2 });
  expect(tracked.hardViolations).toEqual([
    "packages/core/src/example.ts:9: Unused directive",
  ]);
  const all = lintCounts(results, undefined);
  expect(all.counts["apps/cli/src/other.ts|no-var"]).toBe(1);
});

test("parseOxlintReport maps codespaced rules and relative paths", () => {
  const report = JSON.stringify({
    diagnostics: [
      {
        filename: "scripts/example.ts",
        code: "typescript(no-explicit-any)",
        message: "any",
        labels: [{ span: { line: 4 } }],
      },
      {
        filename: "/repo/apps/cli/src/other.ts",
        code: "eslint(no-unused-vars)",
        message: "unused",
        labels: [{ span: { line: 1 } }],
      },
      {
        filename: "scripts/example.ts",
        code: null,
        message: "parse failed",
        labels: [],
      },
    ],
  });
  const results = parseOxlintReport(report, "/repo");
  expect(results).toEqual([
    {
      relativePath: "scripts/example.ts",
      messages: [
        { ruleId: "typescript/no-explicit-any", line: 4, message: "any" },
        { ruleId: null, line: 0, message: "parse failed" },
      ],
    },
    {
      relativePath: "apps/cli/src/other.ts",
      messages: [{ ruleId: "no-unused-vars", line: 1, message: "unused" }],
    },
  ]);
  const mapped = lintCounts(results, undefined);
  expect(mapped.counts["scripts/example.ts|typescript/no-explicit-any"]).toBe(
    1,
  );
  expect(mapped.hardViolations).toEqual(["scripts/example.ts:0: parse failed"]);
});
