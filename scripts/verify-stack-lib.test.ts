import { describe, expect, test } from "bun:test";
import { extractSpecifiers, flagsMatch } from "./verify-stack-lib.ts";

describe("extractSpecifiers", () => {
  test("finds real import, export, bare, dynamic and require forms", () => {
    const source = `
import { expect, test } from "bun:test";
import {
  createAgent,
  type Agent,
} from "@morse/core";
import type { ReactNode } from "react";
export { render } from "ink";
import "bun:test";
const ts = await import("typescript");
const fs = require("node:fs");
`;
    expect(extractSpecifiers(source)).toEqual([
      "bun:test",
      "@morse/core",
      "react",
      "ink",
      "bun:test",
      "typescript",
      "node:fs",
    ]);
  });

  test("ignores the word import inside string literals and messages", () => {
    const source = `
type Action = { kind: "import"; ref: string } | { kind: "open" };
writeFileSync(join(dir, "src/index.ts"), 'import "zod";\\n');
test("credential refs validate on import", async () => {});
const message = \`\${rule} may not import "\${specifier}"\`;
`;
    expect(extractSpecifiers(source)).toEqual([]);
  });

  test("returns relative paths and scoped package names for the caller to filter", () => {
    const source = `
import { a } from "./local";
import { b } from "../up";
import { c } from "@scope/pkg/subpath";
`;
    expect(extractSpecifiers(source)).toEqual([
      "./local",
      "../up",
      "@scope/pkg/subpath",
    ]);
  });

  test("ignores commented-out imports", () => {
    const source = `
// import { x } from "zod";
/* export { y } from "react"; */
import { real } from "ink";
`;
    expect(extractSpecifiers(source)).toEqual(["ink"]);
  });
});

describe("flagsMatch", () => {
  test("compares enum names case-insensitively and ignores separators", () => {
    expect(flagsMatch("react-jsx", "ReactJSX")).toBe(true);
    expect(flagsMatch("esnext", "ESNext")).toBe(true);
    expect(flagsMatch(true, true)).toBe(true);
    expect(flagsMatch("bundler", "node")).toBe(false);
    expect(flagsMatch(undefined, true)).toBe(false);
  });
});
