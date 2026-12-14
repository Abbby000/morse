/**
 * Static-analysis orchestrator: every non-test gate in one command.
 *
 *   bun scripts/check-static.ts              run all gates
 *   bun scripts/check-static.ts --gate lint  run one gate
 *   bun scripts/check-static.ts --list       list gates
 *
 * Gates run sequentially and all of them run even after a failure, so
 * one invocation reports the full damage. Exit code is nonzero when
 * any gate fails. Tests are not part of this gate set; run
 * `bun test` alongside. The format gate is skipped on Windows:
 * `bun fmt --check` reports every CRLF working-tree file as drift,
 * while CI checks out LF and enforces it there.
 */
import { resolve } from "node:path";

export type Gate = {
  readonly name: string;
  readonly cmd: readonly string[];
  readonly skipOnWindows?: boolean;
};

export const GATES: readonly Gate[] = [
  { name: "stack", cmd: ["bun", "scripts/verify-stack.ts"] },
  { name: "hooks", cmd: ["bun", "scripts/check-hooks.ts"] },
  { name: "types", cmd: ["bun", "run", "check"] },
  { name: "lint", cmd: ["bun", "scripts/check-lint.ts"] },
  { name: "hygiene", cmd: ["bun", "scripts/check-hygiene.ts", "--all"] },
  { name: "comments", cmd: ["bun", "scripts/check-comments.ts"] },
  { name: "boundaries", cmd: ["bun", "scripts/check-boundaries.ts"] },
  { name: "modules", cmd: ["bun", "scripts/check-modules.ts"] },
  { name: "readmes", cmd: ["bun", "scripts/check-readmes.ts"] },
  { name: "cycles", cmd: ["bun", "scripts/check-cycles.ts"] },
  { name: "deadcode", cmd: ["bun", "scripts/check-deadcode.ts"] },
  { name: "secrets", cmd: ["bun", "scripts/check-secrets.ts"] },
  { name: "canary", cmd: ["bun", "scripts/check-secret-canary.ts"] },
  { name: "api", cmd: ["bun", "scripts/check-api-snapshot.ts"] },
  {
    name: "integrity",
    cmd: ["bun", "scripts/check-test-integrity.ts"],
  },
  { name: "licenses", cmd: ["bun", "scripts/check-licenses.ts"] },
  { name: "manifest", cmd: ["bun", "scripts/check-manifest-sync.ts"] },
  { name: "pack-evals", cmd: ["bun", "scripts/check-pack-evals.ts"] },
  { name: "decisions", cmd: ["bun", "scripts/check-decisions.ts"] },
  { name: "size", cmd: ["bun", "scripts/check-size.ts", "--all"] },
  { name: "diff-size", cmd: ["bun", "scripts/check-diff-size.ts"] },
  {
    name: "test-accompaniment",
    cmd: ["bun", "scripts/check-test-accompaniment.ts"],
  },
  { name: "dup", cmd: ["bun", "run", "dup"] },
  { name: "docs", cmd: ["bun", "run", "docs:check"] },
  { name: "burndown", cmd: ["bun", "scripts/check-burndown.ts"] },
  {
    name: "fmt",
    cmd: [
      "bun",
      "fmt",
      "--no-script",
      "--check",
      "apps",
      "packages",
      "scripts",
      "evals",
    ],
    skipOnWindows: true,
  },
  { name: "audit", cmd: ["bun", "audit"] },
];

export function selectGates(
  gates: readonly Gate[],
  names: readonly string[],
): readonly Gate[] {
  if (names.length === 0) return gates;
  const wanted = new Set(names);
  return gates.filter((gate) => wanted.has(gate.name));
}

export function unknownGateNames(
  gates: readonly Gate[],
  names: readonly string[],
): readonly string[] {
  const known = new Set(gates.map((gate) => gate.name));
  return names.filter((name) => !known.has(name));
}

function parseGateNames(args: readonly string[]): string[] {
  const names: string[] = [];
  for (let index = 0; index < args.length; index++) {
    if (args[index] === "--gate") {
      const name = args[index + 1] ?? "";
      if (name !== "") names.push(name);
      index++;
    }
  }
  return names;
}

type GateResult = {
  readonly name: string;
  readonly ok: boolean;
  readonly skipped: boolean;
  readonly seconds: number;
};

function gateState(result: GateResult): string {
  if (result.skipped) return "skipped";
  return result.ok ? "ok" : "FAIL";
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, "..");
  const args = process.argv.slice(2);
  if (args.includes("--list")) {
    for (const gate of GATES) {
      console.log(`${gate.name}\t${gate.cmd.join(" ")}`);
    }
    process.exit(0);
  }
  const names = parseGateNames(args);
  const unknown = unknownGateNames(GATES, names);
  if (unknown.length > 0) {
    console.error(`unknown gate(s): ${unknown.join(", ")}`);
    console.error("run with --list for gate names");
    process.exit(1);
  }
  const selected = selectGates(GATES, names);
  const results: GateResult[] = [];
  for (const gate of selected) {
    if (gate.skipOnWindows === true && process.platform === "win32") {
      console.log(`\n[static] ${gate.name}: skipped on Windows (CRLF false-positives; enforced in CI)`);
      results.push({ name: gate.name, ok: true, skipped: true, seconds: 0 });
      continue;
    }
    console.log(`\n[static] ${gate.name}: ${gate.cmd.join(" ")}`);
    const started = Date.now();
    const result = Bun.spawnSync({
      cmd: [...gate.cmd],
      cwd: root,
      stdout: "inherit",
      stderr: "inherit",
    });
    const seconds = Math.round((Date.now() - started) / 1000);
    const ok = result.exitCode === 0;
    console.log(
      `[static] ${gate.name}: ${ok ? "ok" : "FAIL"} (${seconds}s)`,
    );
    results.push({ name: gate.name, ok, skipped: false, seconds });
  }
  console.log("\n[static] summary:");
  for (const result of results) {
    console.log(`  ${result.name}: ${gateState(result)} (${result.seconds}s)`);
  }
  const failed = results.filter((result) => !result.ok);
  if (failed.length > 0) {
    console.error(
      `[static] ${failed.length} gate(s) failed: ${failed.map((r) => r.name).join(", ")}`,
    );
    process.exit(1);
  }
  console.log("[static] all gates ok");
}
