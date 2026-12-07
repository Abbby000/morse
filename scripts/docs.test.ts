import { expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dir, "..");

function markdownFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...markdownFiles(path));
    } else if (entry.name.endsWith(".md")) {
      files.push(path);
    }
  }
  return files;
}

function relative(path: string): string {
  return path.slice(root.length + 1).replace(/\\/g, "/");
}

const documents = [...markdownFiles(root), join(root, "README.md")];
const scriptPattern =
  /scripts\/[A-Za-z0-9._/-]+\.(?:ts|tsx|json|js)(?![A-Za-z0-9])/g;

test("every documented script path exists", () => {
  const failures: string[] = [];
  const seen = new Set<string>();
  for (const document of documents) {
    const source = readFileSync(document, "utf8");
    for (const match of source.matchAll(scriptPattern)) {
      const path = match[0];
      if (seen.has(path)) continue;
      seen.add(path);
      if (!existsSync(resolve(root, path))) {
        failures.push(`${relative(document)}: ${path}`);
      }
    }
  }
  expect(failures).toEqual([]);
});

test("decision rows are tab separated strings", () => {
  const rows = readFileSync(join(root, "docs/canonical/decisions.tsv"), "utf8")
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "" && !line.startsWith("ts\t"));
  const bad = rows.filter(
    (line) => line.includes("System.Object[]") || line.split("\t").length !== 6,
  );
  expect(bad).toEqual([]);
});

test("generated status names the gate scripts", () => {
  const status = readFileSync(
    join(root, "docs/generated/generated-status.md"),
    "utf8",
  );
  expect(status).toContain("Generated repository status");
  expect(status).toContain("bun run docs:generate");
  expect(status).toContain("bun run check:scripts");
});
