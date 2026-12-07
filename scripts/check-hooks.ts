/**
 * Hook-presence gate: the pre-commit gates only run when lefthook is
 * installed, so a fresh clone silently skips them until setup.
 *
 *   bun scripts/check-hooks.ts
 *
 * Skipped under CI, where checkouts have no installed hooks and the
 * static gates run directly instead. Fix a failure with
 * `bun run setup` (installs dependencies, then lefthook hooks).
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";

export function hookRunsLefthook(text: string): boolean {
  return text.includes("lefthook");
}

function hooksDirectory(root: string): string {
  const text = execFileSync("git", ["rev-parse", "--git-path", "hooks"], {
    cwd: root,
    encoding: "utf8",
  }).trim();
  return isAbsolute(text) ? text : resolve(root, text);
}

if (import.meta.main) {
  if (process.env["CI"] !== undefined && process.env["CI"] !== "") {
    console.log("hooks ok (skipped in CI; gates run directly there)");
    process.exit(0);
  }
  const root = resolve(import.meta.dir, "..");
  let directory: string;
  try {
    directory = hooksDirectory(root);
  } catch {
    console.error("hooks: cannot resolve the git hooks directory");
    process.exit(1);
  }
  const hookPath = join(directory, "pre-commit");
  if (!existsSync(hookPath)) {
    console.error(
      "hooks: no pre-commit hook installed. Run `bun run setup` to install the lefthook gates.",
    );
    process.exit(1);
  }
  const text = readFileSync(hookPath, "utf8");
  if (!hookRunsLefthook(text)) {
    console.error(
      "hooks: pre-commit hook does not run lefthook. Run `bun run setup` to install the gates.",
    );
    process.exit(1);
  }
  console.log("hooks ok (lefthook pre-commit installed)");
}
