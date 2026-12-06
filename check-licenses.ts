import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * License gate: every installed package must declare a license from
 * `ALLOWED_LICENSES`, or be listed by exact package name in
 * `LICENSE_EXCEPTIONS`. `checkLicenses` is a pure function over package
 * metadata records (`{name, license}`); callers pass whatever records
 * they collected and get back one violation string per offending
 * package, each naming the package.
 *
 * Limits: the CLI in this file only scans the top level of
 * `node_modules` (one package.json per package directory, and one
 * per package inside an `@scope` directory), which under Bun's isolated
 * install are the direct dependencies. Transitive packages kept only
 * in the `.bun` store are not seen here. A compound SPDX expression
 * (for example `MIT OR Apache-2.0`) does not match the allowlist and
 * is reported, so it needs a reviewed allowlist change or exception.
 */

export type PackageLicenseRecord = {
  readonly name: string;
  readonly license?: string | null;
};

export const ALLOWED_LICENSES: ReadonlySet<string> = new Set([
  "MIT",
  "ISC",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "Apache-2.0",
  "MPL-2.0",
  "CC0-1.0",
  "Unlicense",
  "0BSD",
]);

// First-party workspace packages: they declare no license field in
// their package.json (the root package is private), so they are
// excepted here by exact package name. Keep this list in this file;
// a human reviews additions.
export const LICENSE_EXCEPTIONS: ReadonlySet<string> = new Set([
  "@morse/adapters-codex",
  "@morse/adapters-local",
  "@morse/connect",
  "@morse/core",
  "@morse/ui",
]);

export function checkLicenses(
  packages: readonly PackageLicenseRecord[],
  exceptions: ReadonlySet<string> = LICENSE_EXCEPTIONS,
): string[] {
  const violations: string[] = [];
  for (const pkg of packages) {
    if (exceptions.has(pkg.name)) continue;
    const license = pkg.license?.trim() ?? "";
    if (license === "") {
      violations.push(`${pkg.name}: missing license`);
    } else if (!ALLOWED_LICENSES.has(license)) {
      violations.push(`${pkg.name}: license "${license}" is not allowed`);
    }
  }
  return violations;
}

function licenseType(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  }
  if (value !== null && typeof value === "object" && "type" in value) {
    const type = (value as { type: unknown }).type;
    return licenseType(type);
  }
  return null;
}

function normalizeLicense(pkg: Record<string, unknown>): string | null {
  const fromLicense = licenseType(pkg.license);
  if (fromLicense !== null) return fromLicense;
  const licenses = pkg.licenses;
  if (typeof licenses === "string") return licenseType(licenses);
  if (Array.isArray(licenses)) {
    const parts = licenses
      .map((entry) => licenseType(entry))
      .filter((part): part is string => part !== null);
    return parts.length > 0 ? parts.join(" OR ") : null;
  }
  return null;
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

export function scanInstalledPackages(rootDir: string): PackageLicenseRecord[] {
  const modulesDir = join(rootDir, "node_modules");
  const packages: PackageLicenseRecord[] = [];
  if (!existsSync(modulesDir)) return packages;

  const readPackage = (dir: string, fallbackName: string): void => {
    const manifestPath = join(dir, "package.json");
    if (!existsSync(manifestPath)) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(readFileSync(manifestPath, "utf8"));
    } catch {
      packages.push({ name: fallbackName, license: null });
      return;
    }
    if (parsed === null || typeof parsed !== "object") {
      packages.push({ name: fallbackName, license: null });
      return;
    }
    const pkg: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(parsed)) pkg[key] = value;
    const name =
      typeof pkg.name === "string" && pkg.name.trim() !== ""
        ? pkg.name
        : fallbackName;
    packages.push({ name, license: normalizeLicense(pkg) });
  };

  for (const entry of readdirSync(modulesDir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = join(modulesDir, entry.name);
    if (!isDirectory(full)) continue;
    if (entry.name.startsWith("@")) {
      for (const scoped of readdirSync(full, { withFileTypes: true })) {
        if (scoped.name.startsWith(".")) continue;
        const scopedFull = join(full, scoped.name);
        if (!isDirectory(scopedFull)) continue;
        readPackage(scopedFull, `${entry.name}/${scoped.name}`);
      }
    } else {
      readPackage(full, entry.name);
    }
  }
  packages.sort((a, b) => a.name.localeCompare(b.name));
  return packages;
}

if (import.meta.main) {
  const rootDir = process.cwd();
  if (!existsSync(join(rootDir, "node_modules"))) {
    console.error("missing node_modules; run: bun install");
    process.exit(1);
  }
  const packages = scanInstalledPackages(rootDir);
  console.log(`scanned ${packages.length} packages`);
  const violations = checkLicenses(packages);
  if (violations.length > 0) {
    console.error("license violations:");
    for (const violation of violations) console.error(`- ${violation}`);
    process.exit(1);
  }
  console.log("licenses: ok");
}
