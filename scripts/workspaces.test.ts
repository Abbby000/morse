import { expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dir, "..");

function readJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(root, path), "utf8")) as Record<
    string,
    unknown
  >;
}

const manifest = readJson("package.json");
const architecture = readJson("architecture.json") as {
  packages: readonly {
    name: string;
    src: string;
    relativeBase: string;
  }[];
};
const tsconfig = readJson("tsconfig.json") as {
  include: readonly string[];
};

function workspaceSources(): string[] {
  const sources: string[] = [];
  for (const pattern of manifest["workspaces"] as readonly string[]) {
    if (pattern.endsWith("/*")) {
      const parent = pattern.slice(0, -2);
      for (const entry of readdirSync(join(root, parent), {
        withFileTypes: true,
      })) {
        const source = `${parent}/${entry.name}/src`;
        if (entry.isDirectory() && existsSync(join(root, source))) {
          sources.push(source);
        }
      }
      continue;
    }
    const source = `${pattern}/src`;
    if (existsSync(join(root, source))) sources.push(source);
  }
  return sources.sort();
}

function matches(glob: string, path: string): boolean {
  const source = glob
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\/\*\*\//g, "\u0000")
    .replace(/\*\*/g, ".*")
    .replace(/\*/g, "[^/]*")
    .replace(/\u0000/g, "(?:/.*)?/");
  return new RegExp(`^${source}$`).test(path);
}

test("architecture lists exactly the workspace source roots", () => {
  const declared = architecture.packages.map((rule) => rule.src).sort();
  expect(declared).toEqual(workspaceSources());
});

test("every package uses its source root as the relative base", () => {
  for (const rule of architecture.packages) {
    expect(rule.relativeBase).toBe(rule.src);
  }
});

test("tsconfig covers every declared source root", () => {
  for (const rule of architecture.packages) {
    expect(
      tsconfig.include.some((pattern) => matches(pattern, `${rule.src}/x.ts`)),
    ).toBe(true);
    expect(
      tsconfig.include.some((pattern) => matches(pattern, `${rule.src}/x.tsx`)),
    ).toBe(true);
  }
});
