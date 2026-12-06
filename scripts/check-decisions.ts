import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Decision-pointer gate: every repo path named in `docs/canonical/decisions.tsv`
 * must still exist in the tree. Rows are history, so a moved file gets
 * its pointer repaired to the new location; a local temp path is a
 * violation because it resolves on exactly one machine.
 */

const REPO_ROOTS = ["packages", "apps", "scripts", "docs", "evals", ".agents"];
const PATH_EXTENSIONS = [".ts", ".tsx", ".md", ".json", ".yml", ".tsv"];
const ABSOLUTE_LOCAL = /^[A-Za-z]:[\\/]/;

function cleanToken(raw: string): string {
  let token = raw.replace(/^["'(<{[]+/, "").replace(/["')>}\].,;]+$/, "");
  // Strip a trailing :line or :start-end suffix (possibly repeated).
  token = token.replace(/(:\d+(?:-\d+)?)+$/, "");
  return token;
}

export function extractRepoPaths(text: string): string[] {
  const found: string[] = [];
  for (const raw of text.split(/[\s;]+/)) {
    const token = cleanToken(raw);
    if (token === "" || token.includes("*")) continue;
    if (token.includes("<") || token.includes(">")) continue;
    if (token.includes("://")) continue;
    if (ABSOLUTE_LOCAL.test(token)) {
      found.push(token);
    } else if (!token.includes("/")) {
      continue;
    } else if (
      REPO_ROOTS.some((root) => token.startsWith(`${root}/`)) ||
      PATH_EXTENSIONS.some((ext) => token.endsWith(ext))
    ) {
      found.push(token);
    }
  }
  return found;
}

export function checkDecisionsText(
  text: string,
  exists: (path: string) => boolean,
): string[] {
  const violations: string[] = [];
  const lines = text.split("\n");
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i] ?? "";
    for (const path of extractRepoPaths(line)) {
      if (ABSOLUTE_LOCAL.test(path)) {
        violations.push(`line ${i + 1}: local temp pointer ${path}`);
      } else if (!exists(path)) {
        violations.push(`line ${i + 1}: missing ${path}`);
      }
    }
  }
  return violations;
}

if (import.meta.main) {
  const rootDir = process.cwd();
  const text = readFileSync(
    join(rootDir, "docs", "canonical", "decisions.tsv"),
    "utf8",
  );
  const violations = checkDecisionsText(text, (path) =>
    existsSync(join(rootDir, path)),
  );
  if (violations.length > 0) {
    console.error("decision-pointer violations:");
    for (const violation of violations) console.error(`- ${violation}`);
    process.exit(1);
  }
  console.log("decision pointers: ok");
}
