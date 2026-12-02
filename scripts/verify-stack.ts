#!/usr/bin/env bun
/**
 * verify-stack.ts
 * Compares .agents/stack.manifest.json (what we SAY the stack is) with reality
 * (what is installed and configured). Exit code 1 on any error.
 * Run: bun run scripts/verify-stack.ts [--json] [--no-imports]
 */
import {
  existsSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
} from "node:fs";
import { builtinModules } from "node:module";
import { dirname, join, relative, sep } from "node:path";
import { extractSpecifiers, flagsMatch } from "./verify-stack-lib.ts";

type Severity = "error" | "warn";
type Finding = { severity: Severity; check: string; message: string };

type Manifest = {
  schema: number;
  runtime: { name: "bun"; range: string };
  packageManager: {
    name: "bun";
    lockfiles: string[];
    forbiddenLockfiles: string[];
  };
  packages: Record<string, string>; // name -> required semver range (installed version)
  peerChecks: string[]; // packages whose peerDependencies must be satisfied by what is installed
  tsconfig: { file: string; mustEqual: Record<string, unknown> };
  requiredScripts: string[]; // must exist in root package.json scripts
  forbiddenPackages: string[];
  importScan: { roots: string[]; ignoreSpecifiers: string[] };
};

const root = process.cwd();
const findings: Finding[] = [];
const add = (severity: Severity, check: string, message: string) =>
  findings.push({ severity, check, message });

const args = new Set(process.argv.slice(2));
const readJson = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;
const satisfies = (version: string, range: string) =>
  Bun.semver.satisfies(version, range);

const manifestPath = join(root, ".agents", "stack.manifest.json");
if (!existsSync(manifestPath)) {
  console.error(
    `Missing ${relative(root, manifestPath)}. Create it during stack discovery first.`,
  );
  process.exit(1);
}
const manifest = readJson<Manifest>(manifestPath);
const rootPkg = readJson<any>(join(root, "package.json"));

// 1. Runtime
if (!satisfies(Bun.version, manifest.runtime.range)) {
  add(
    "error",
    "runtime",
    `Bun ${Bun.version} does not satisfy "${manifest.runtime.range}"`,
  );
}

// 2. Package manager and lockfiles
const hasLock = manifest.packageManager.lockfiles.some((f) =>
  existsSync(join(root, f)),
);
if (!hasLock)
  add(
    "error",
    "lockfile",
    `None of ${manifest.packageManager.lockfiles.join(", ")} found`,
  );
for (const f of manifest.packageManager.forbiddenLockfiles) {
  if (existsSync(join(root, f)))
    add("error", "lockfile", `Forbidden lockfile present: ${f}`);
}

// Workspace discovery: every package.json outside node_modules/dist/.git
const walkFiles = (dir: string, out: string[] = []): string[] => {
  for (const entry of readdirSync(dir)) {
    if (
      entry === "node_modules" ||
      entry === "dist" ||
      entry.startsWith(".git")
    )
      continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
};
const allFiles = walkFiles(root);
const pkgFiles = allFiles.filter((f) => f.endsWith(`${sep}package.json`));
const declaredIn = (pkg: any) => ({
  ...pkg.dependencies,
  ...pkg.devDependencies,
  ...pkg.peerDependencies,
  ...pkg.optionalDependencies,
});

// Resolve like Node does: walk up from a directory looking for node_modules/<name>
const resolveFrom = (
  name: string,
  from: string,
): { version: string; dir: string } | null => {
  let dir = from;
  while (true) {
    const p = join(dir, "node_modules", name, "package.json");
    if (existsSync(p))
      return {
        version: readJson<any>(p).version,
        dir: realpathSync(dirname(p)),
      };
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
};
const declaringDirs = (name: string): string[] => {
  const dirs = pkgFiles
    .filter((f) => name in declaredIn(readJson<any>(f)))
    .map((f) => dirname(f));
  return dirs.length > 0 ? dirs : [root];
};

// 3. Installed package versions, resolved from each package that declares them
for (const [name, range] of Object.entries(manifest.packages)) {
  for (const dir of declaringDirs(name)) {
    const where = relative(root, dir) || ".";
    const found = resolveFrom(name, dir);
    if (!found)
      add(
        "error",
        "packages",
        `${name} is not installed for ${where} (expected ${range}). Run bun install.`,
      );
    else if (!satisfies(found.version, range))
      add(
        "error",
        "packages",
        `${name}@${found.version} (for ${where}) does not satisfy "${range}"`,
      );
  }
}

// 4. Peer dependency checks (e.g. Ink vs React) against what is really installed
for (const name of manifest.peerChecks) {
  for (const dir of declaringDirs(name)) {
    const where = relative(root, dir) || ".";
    const found = resolveFrom(name, dir);
    if (!found) continue; // already reported above
    const pj = readJson<any>(join(found.dir, "package.json"));
    const peers: Record<string, string> = pj.peerDependencies ?? {};
    const meta: Record<string, { optional?: boolean }> =
      pj.peerDependenciesMeta ?? {};
    for (const [peer, range] of Object.entries(peers)) {
      const v = resolveFrom(peer, found.dir) ?? resolveFrom(peer, dir);
      if (!v) {
        if (!meta[peer]?.optional)
          add(
            "error",
            "peers",
            `${name} (for ${where}) needs peer ${peer}@${range}, which is not installed`,
          );
      } else if (!satisfies(v.version, range)) {
        add(
          "error",
          "peers",
          `${name} (for ${where}) needs ${peer}@${range} but ${v.version} is installed`,
        );
      }
    }
  }
}

// 5. tsconfig flags. TypeScript 7 has no programmatic compiler API, so ask the
// installed CLI for the resolved config; --showConfig applies "extends" for us.
try {
  const cfgPath = join(root, manifest.tsconfig.file);
  const result = Bun.spawnSync({
    cmd: ["bunx", "tsc", "--showConfig", "-p", cfgPath],
    stdout: "pipe",
    stderr: "pipe",
  });
  const stdout = new TextDecoder().decode(result.stdout);
  if (result.exitCode !== 0) {
    throw new Error(
      new TextDecoder().decode(result.stderr).trim() ||
        stdout.trim() ||
        "tsc failed",
    );
  }
  const resolved = JSON.parse(stdout) as {
    compilerOptions?: Record<string, unknown>;
  };
  const opts = resolved.compilerOptions ?? {};
  for (const [key, expected] of Object.entries(manifest.tsconfig.mustEqual)) {
    const actual = opts[key];
    if (!flagsMatch(actual, expected)) {
      add(
        "error",
        "tsconfig",
        `${manifest.tsconfig.file}: ${key} is ${String(actual)}, manifest says ${String(expected)}`,
      );
    }
  }
} catch (e) {
  add(
    "error",
    "tsconfig",
    `Could not evaluate tsconfig: ${(e as Error).message}`,
  );
}

// 6. Required scripts and forbidden packages
for (const s of manifest.requiredScripts) {
  if (!rootPkg.scripts?.[s])
    add("error", "scripts", `package.json is missing script "${s}"`);
}
for (const name of manifest.forbiddenPackages) {
  const declared = pkgFiles.some((f) => name in declaredIn(readJson<any>(f)));
  if (declared)
    add(
      "error",
      "forbidden",
      `${name} is declared in a package.json but must not be used`,
    );
}

// 7. Import scan: every bare import must be declared by the nearest package.json
if (!args.has("--no-imports")) {
  const nodeBuiltins = new Set([
    ...builtinModules,
    ...builtinModules.map((m) => `node:${m}`),
  ]);
  const workspaceNames = new Set<string>();
  const pkgCache = new Map<string, any>();
  for (const f of pkgFiles) {
    const n = readJson<any>(f).name;
    if (n) workspaceNames.add(n);
  }
  const allDeclared = declaredIn;
  const nearestPkg = (file: string): { dir: string; pkg: any } => {
    let dir = dirname(file);
    while (dir.startsWith(root)) {
      const p = join(dir, "package.json");
      if (existsSync(p)) {
        if (!pkgCache.has(p)) pkgCache.set(p, readJson<any>(p));
        return { dir, pkg: pkgCache.get(p) };
      }
      dir = dirname(dir);
    }
    return { dir: root, pkg: rootPkg };
  };
  const ignore = manifest.importScan.ignoreSpecifiers.map((p) => new RegExp(p));
  const seen = new Set<string>();
  for (const r of manifest.importScan.roots) {
    const dir = join(root, r);
    if (!existsSync(dir)) continue;
    const files = allFiles.filter((f) => f.startsWith(dir + sep));
    for (const file of files.filter((f) => /\.(m|c)?(t|j)sx?$/.test(f))) {
      const text = readFileSync(file, "utf8");
      const { pkg } = nearestPkg(file);
      const declared = allDeclared(pkg);
      for (const spec of extractSpecifiers(text)) {
        if (
          spec.startsWith(".") ||
          spec.startsWith("/") ||
          spec.startsWith("#")
        )
          continue;
        if (spec === "bun" || spec.startsWith("bun:") || nodeBuiltins.has(spec))
          continue;
        if (ignore.some((x) => x.test(spec))) continue;
        const name = spec.startsWith("@")
          ? spec.split("/").slice(0, 2).join("/")
          : spec.split("/")[0]!;
        if (name in declared || workspaceNames.has(name) || name === pkg.name)
          continue;
        const key = `${file}::${name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        add(
          "error",
          "imports",
          `${relative(root, file).split(sep).join("/")} imports "${name}", not declared in its package.json`,
        );
      }
    }
  }
}

// Report
if (args.has("--json")) {
  console.log(
    JSON.stringify(
      { ok: !findings.some((f) => f.severity === "error"), findings },
      null,
      2,
    ),
  );
} else if (findings.length === 0) {
  console.log("verify-stack: OK (manifest matches reality)");
} else {
  for (const f of findings)
    console.log(
      `${f.severity.toUpperCase().padEnd(5)} [${f.check}] ${f.message}`,
    );
  console.log(
    `\nverify-stack: ${findings.filter((f) => f.severity === "error").length} error(s)`,
  );
}
process.exit(findings.some((f) => f.severity === "error") ? 1 : 0);
