/**
 * Lint gate: Oxlint over the whole tree, ratcheted against
 * `scripts/oxlint-baseline.json`.
 *
 * ESLint was retired in favour of Oxlint native rules. Type-aware
 * rules need a Go or Rust backend, which this repo does not install.
 * Type errors stay with `bun check`, and typedness casts stay with
 * the hygiene gate.
 *
 *   bun scripts/check-lint.ts                     check (dirs on disk)
 *   bun scripts/check-lint.ts --write --tracked   record tracked debt
 *
 * Any file/rule count above the baseline fails, so new violations
 * cannot land while recorded debt can only shrink. Parse errors and
 * unused disable directives are never baselined. An `eslint-disable`
 * comment must name its rules and carry a `-- because…` reason of at
 * least ten characters; blanket disables fail outright.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import {
  compareBaseline,
  countKeys,
  isRecord,
  readBaseline,
  serializeBaseline,
  type Baseline,
} from "./baseline";
import { gitTrackedFiles, listSourceFiles } from "./source-walk";

export const LINT_DIRS = ["apps", "packages", "scripts", "evals"] as const;
export const BASELINE_RELATIVE = join("scripts", "oxlint-baseline.json");

type LintMessage = {
  readonly ruleId: string | null;
  readonly line: number;
  readonly message: string;
};

type LintResult = {
  readonly relativePath: string;
  readonly messages: readonly LintMessage[];
};

const DISABLE_MARKER = "eslint-disable";
const RULE_LIST = /^[\w/@-]+(\s*,\s*[\w/@-]+)*$/;

/**
 * Text after a disable marker on one line, or null when the marker
 * is not in directive position. Directive position means the marker
 * opens a comment (line start, block start, or block continuation),
 * or follows a `//` whose preceding code contains no quote — the
 * quote guard keeps string literals that merely mention the marker
 * from being read as directives.
 */
function directiveRest(line: string): string | null {
  const trimmed = line.trimStart();
  let afterOpener: string | null = null;
  if (trimmed.startsWith("//")) afterOpener = trimmed.slice(2);
  else if (trimmed.startsWith("/*")) afterOpener = trimmed.slice(2);
  else if (trimmed.startsWith("*")) afterOpener = trimmed.slice(1);
  if (afterOpener !== null) {
    const rest = afterOpener.trimStart();
    return rest.startsWith(DISABLE_MARKER)
      ? rest.slice(DISABLE_MARKER.length)
      : null;
  }
  const commentAt = line.lastIndexOf("//");
  if (commentAt < 0) return null;
  const beforeComment = line.slice(0, commentAt);
  if (/["'`]/.test(beforeComment)) return null;
  const rest = line.slice(commentAt + 2).trimStart();
  return rest.startsWith(DISABLE_MARKER)
    ? rest.slice(DISABLE_MARKER.length)
    : null;
}

/** A disable directive is legal only when scoped and justified. */
export function disableViolations(
  source: string,
  path: string,
): readonly string[] {
  const violations: string[] = [];
  const lines = source.split("\n");
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? "";
    const rest = directiveRest(line);
    if (rest === null) continue;
    const where = `${path}:${index + 1}`;
    const [helper, ...reasonParts] = rest.split("--");
    const rules = (helper ?? "")
      .replace(/^-next-line\b/, "")
      .replace(/^-line\b/, "")
      .replace(/\*\/\s*$/, "")
      .trim();
    if (rules === "") {
      violations.push(
        `${where}: blanket eslint-disable; name the rule(s) it silences`,
      );
      continue;
    }
    if (!RULE_LIST.test(rules)) {
      violations.push(
        `${where}: malformed eslint-disable rule list "${rules}"`,
      );
      continue;
    }
    const reason = reasonParts.join("--").trim();
    if (reason.length < 10) {
      violations.push(
        `${where}: eslint-disable needs a -- reason of at least 10 characters`,
      );
    }
  }
  return violations;
}

function oxlintRuleId(code: string): string {
  const match = /^([^(]+)\(([^)]+)\)$/.exec(code);
  if (match === null) return code;
  const namespace = match[1] ?? "";
  const rule = match[2] ?? code;
  return namespace === "eslint" ? rule : `${namespace}/${rule}`;
}

export function parseOxlintReport(
  text: string,
  root: string,
): readonly LintResult[] {
  const parsed: unknown = JSON.parse(text);
  if (!isRecord(parsed) || !Array.isArray(parsed["diagnostics"])) {
    throw new Error("oxlint JSON report has no diagnostics array");
  }
  const byPath = new Map<string, LintMessage[]>();
  for (const entry of parsed["diagnostics"]) {
    if (!isRecord(entry)) continue;
    const filename = entry["filename"];
    if (typeof filename !== "string") continue;
    const relativePath = (
      isAbsolute(filename) ? relative(root, filename) : filename
    )
      .split(sep)
      .join("/");
    let line = 0;
    const labels = entry["labels"];
    if (Array.isArray(labels)) {
      const first: unknown = labels[0];
      if (isRecord(first) && isRecord(first["span"])) {
        const spanLine = first["span"]["line"];
        if (typeof spanLine === "number") line = spanLine;
      }
    }
    const code = entry["code"];
    const message = entry["message"];
    const parsedMessage: LintMessage = {
      ruleId: typeof code === "string" ? oxlintRuleId(code) : null,
      line,
      message: typeof message === "string" ? message : "",
    };
    const existing = byPath.get(relativePath);
    if (existing === undefined) {
      byPath.set(relativePath, [parsedMessage]);
    } else {
      existing.push(parsedMessage);
    }
  }
  return [...byPath].map(([relativePath, messages]) => ({
    relativePath,
    messages,
  }));
}

export type LintCounts = {
  readonly counts: Baseline;
  readonly hardViolations: readonly string[];
};

export function lintCounts(
  results: readonly LintResult[],
  tracked: ReadonlySet<string> | undefined,
): LintCounts {
  const keys: string[] = [];
  const hard: string[] = [];
  for (const result of results) {
    if (tracked !== undefined && !tracked.has(result.relativePath)) {
      continue;
    }
    for (const message of result.messages) {
      if (message.ruleId === null) {
        hard.push(`${result.relativePath}:${message.line}: ${message.message}`);
      } else {
        keys.push(`${result.relativePath}|${message.ruleId}`);
      }
    }
  }
  return { counts: countKeys(keys), hardViolations: hard };
}

function collectDisableViolations(root: string): string[] {
  const violations: string[] = [];
  for (const path of listSourceFiles(root, LINT_DIRS)) {
    const absolute = resolve(root, path);
    if (!existsSync(absolute)) continue;
    violations.push(...disableViolations(readFileSync(absolute, "utf8"), path));
  }
  return violations;
}

function runOxlint(root: string): string {
  const result = Bun.spawnSync({
    cmd: ["bunx", "oxlint", ...LINT_DIRS, "--format", "json"],
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  const stdout = new TextDecoder().decode(result.stdout);
  if (stdout.trim() === "") {
    const stderr = new TextDecoder().decode(result.stderr);
    throw new Error(
      `oxlint produced no report (exit ${result.exitCode}): ${stderr.trim()}`,
    );
  }
  return stdout;
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, "..");
  const args = process.argv.slice(2);
  const writeMode = args.includes("--write");
  const trackedOnly = args.includes("--tracked");
  const baselinePath = join(root, BASELINE_RELATIVE);

  const disableProblems = collectDisableViolations(root);
  const tracked = trackedOnly ? gitTrackedFiles(root) : undefined;
  const oxlintMapped = lintCounts(
    parseOxlintReport(runOxlint(root), root),
    tracked,
  );

  const fatal = [...oxlintMapped.hardViolations, ...disableProblems];
  if (fatal.length > 0) {
    for (const problem of fatal) console.error(problem);
    process.exit(1);
  }

  const baselines = [
    {
      label: "oxlint",
      relative: BASELINE_RELATIVE,
      path: baselinePath,
      counts: oxlintMapped.counts,
    },
  ];

  if (writeMode) {
    for (const gate of baselines) {
      writeFileSync(gate.path, serializeBaseline(gate.counts));
      const recorded = Object.values(gate.counts).reduce(
        (sum, n) => sum + n,
        0,
      );
      console.log(
        `wrote ${gate.relative}: ${recorded} violation(s) in ${Object.keys(gate.counts).length} file|rule bucket(s)${trackedOnly ? " (tracked files only)" : ""}`,
      );
    }
    process.exit(0);
  }

  for (const gate of baselines) {
    if (!existsSync(gate.path)) {
      console.error(
        `missing ${gate.relative}; run: bun scripts/check-lint.ts --write --tracked`,
      );
      process.exit(1);
    }
  }

  let failed = false;
  const summaries: string[] = [];
  for (const gate of baselines) {
    const baseline = readBaseline(
      readFileSync(gate.path, "utf8"),
      gate.relative,
    );
    const { violations, shrunk } = compareBaseline(baseline, gate.counts);
    const total = Object.values(gate.counts).reduce((sum, n) => sum + n, 0);
    summaries.push(
      `${gate.label} ${total} baselined violation(s) in ${Object.keys(gate.counts).length} bucket(s)`,
    );
    if (violations.length > 0) {
      failed = true;
      console.error(
        `\n${gate.label}-baseline violations (count grew or is new):`,
      );
      for (const violation of violations.slice(0, 50)) {
        console.error(`- ${violation}`);
      }
      if (violations.length > 50) {
        console.error(`- ...and ${violations.length - 50} more`);
      }
    }
    if (shrunk.length > 0) {
      console.log(
        `${gate.label} baseline can shrink (${shrunk.length} bucket(s)); run: bun scripts/check-lint.ts --write --tracked`,
      );
    }
  }
  if (failed) {
    console.error(
      "\nFix the new violations. To record only shrinkage of old debt:",
    );
    console.error("  bun scripts/check-lint.ts --write --tracked");
    process.exit(1);
  }
  console.log(`lint ok (${summaries.join(", ")})`);
}
