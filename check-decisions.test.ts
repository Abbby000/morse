import { describe, expect, test } from "bun:test";
import { checkDecisionsText, extractRepoPaths } from "./check-decisions.ts";

describe("extractRepoPaths", () => {
  test("finds repo paths and strips line suffixes", () => {
    const text =
      "evidence\tpackages/cli/src/tui/shell.tsx:610-614; scripts/check-boundaries.ts\tdone";
    expect(extractRepoPaths(text)).toEqual([
      "packages/cli/src/tui/shell.tsx",
      "scripts/check-boundaries.ts",
    ]);
  });

  test("skips urls, globs, commands, and bare filenames", () => {
    const text =
      "see https://example.com/a/b.ts; scripts/*-report.txt; bun test packages; main.ts";
    expect(extractRepoPaths(text)).toEqual([]);
  });

  test("finds slash paths by extension outside the repo roots", () => {
    expect(extractRepoPaths("notes in tools/report.md and src/x/y.ts")).toEqual(
      ["tools/report.md", "src/x/y.ts"],
    );
  });

  test("skips angle-bracket placeholders", () => {
    const text = "packages/<name>.ts; apps/<app>/main.ts; docs/<page>.md";
    expect(extractRepoPaths(text)).toEqual([]);
  });

  test("keeps absolute local paths so they can be flagged", () => {
    const text =
      "artifact\tC:\\Users\\x\\AppData\\Temp\\opencode\\baseline.txt";
    expect(extractRepoPaths(text)).toEqual([
      "C:\\Users\\x\\AppData\\Temp\\opencode\\baseline.txt",
    ]);
  });
});

describe("checkDecisionsText", () => {
  const header = "ts\tphase\tdecision\twhy\tevidence\tresult\n";
  const exists = (path: string) => path === "apps/cli/src/main.ts";

  test("passes when every repo pointer exists", () => {
    const text = `${header}2026\tx\td\tw\tapps/cli/src/main.ts\tok\n`;
    expect(checkDecisionsText(text, exists)).toEqual([]);
  });

  test("fails on a pointer that does not exist", () => {
    const text = `${header}2026\tx\td\tw\tpackages/cli/src/main.ts\tok\n`;
    const violations = checkDecisionsText(text, exists);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("packages/cli/src/main.ts");
  });

  test("fails on an absolute local temp pointer", () => {
    const text = `${header}2026\tx\td\tw\tC:\\Users\\x\\Temp\\a.txt\tok\n`;
    const violations = checkDecisionsText(text, () => true);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("local temp pointer");
  });
});
