import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

export type ReleaseId = {
  readonly generation: 0;
  readonly series: number;
  readonly counter: number;
};

export type NextReleaseOptions = {
  readonly bumpSeries: boolean;
};

const root = resolve(import.meta.dir, "..");

export const packagePaths = [
  "apps/cli/package.json",
  "apps/server/package.json",
  "packages/connect/package.json",
  "packages/core/package.json",
  "packages/ui/package.json",
  "packages/adapters/codex/package.json",
  "packages/adapters/local/package.json",
] as const;

export const releaseVersion = (id: ReleaseId): string =>
  `${id.generation}.${id.series}.${id.counter}`;

export const releaseTag = (id: ReleaseId): string => `v${releaseVersion(id)}`;

export const parseReleaseTag = (
  tag: string,
): { readonly series: number; readonly counter: number } | null => {
  const match = /^v0\.(\d+)\.(\d+)$/.exec(tag);
  if (match === null) return null;
  return { series: Number(match[1]), counter: Number(match[2]) };
};

export const nextRelease = (
  last: ReleaseId | null,
  options: NextReleaseOptions,
): ReleaseId => {
  if (last === null) return { generation: 0, series: 1, counter: 0 };
  if (options.bumpSeries) {
    return { generation: 0, series: last.series + 1, counter: 0 };
  }
  return { generation: 0, series: last.series, counter: last.counter + 1 };
};

const git = (args: readonly string[]): string =>
  execFileSync("git", [...args], { cwd: root, encoding: "utf8" }).trim();

const latestTag = (): string | null => {
  const tags = git(["tag", "--list", "v0.*.*", "--sort=-version:refname"])
    .split("\n")
    .filter((tag) => parseReleaseTag(tag) !== null);
  return tags[0] ?? null;
};

const lastRelease = (tag: string | null): ReleaseId | null => {
  if (tag === null) return null;
  const parsed = parseReleaseTag(tag);
  if (parsed === null) return null;
  return { generation: 0, series: parsed.series, counter: parsed.counter };
};

const readManifestVersions = (): string[] =>
  packagePaths.map((path) => {
    const parsed: unknown = JSON.parse(
      readFileSync(resolve(root, path), "utf8"),
    );
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("version" in parsed)
    ) {
      throw new Error(`${path} has no version field`);
    }
    const version = parsed.version;
    if (typeof version !== "string") {
      throw new Error(`${path} version is not a string`);
    }
    return version;
  });

const rewriteVersion = (path: string, version: string): void => {
  const file = resolve(root, path);
  const text = readFileSync(file, "utf8");
  const next = text.replace(/"version":\s*"[^"]*"/, `"version": "${version}"`);
  if (next === text) throw new Error(`no version field rewritten in ${path}`);
  writeFileSync(file, next);
};

const check = (tag: string | null): number => {
  const versions = readManifestVersions();
  const failures: string[] = [];
  if (new Set(versions).size !== 1) {
    failures.push(`package versions disagree: ${versions.join(", ")}`);
  }
  if (tag !== null) {
    const last = lastRelease(tag);
    if (last === null) {
      failures.push(`tag ${tag} does not parse as a release`);
    } else {
      if (versions[0] !== releaseVersion(last)) {
        failures.push(
          `package version ${versions[0]} does not match tag ${tag}`,
        );
      }
      const versionFile = readFileSync(
        resolve(root, "apps/cli/src/version.ts"),
        "utf8",
      );
      if (!versionFile.includes(`"${releaseVersion(last)}"`)) {
        failures.push(
          `apps/cli/src/version.ts does not carry ${releaseVersion(last)}`,
        );
      }
    }
  }
  for (const failure of failures) console.error(failure);
  if (failures.length > 0) return 1;
  console.log(
    tag === null
      ? "release check ok (no release yet)"
      : `release check ok (${tag})`,
  );
  return 0;
};

const writeRelease = (id: ReleaseId): void => {
  const version = releaseVersion(id);
  for (const path of packagePaths) rewriteVersion(path, version);
  const versionFile = resolve(root, "apps/cli/src/version.ts");
  const text = readFileSync(versionFile, "utf8");
  const next = text.replace(
    /const VERSION = "[^"]*"/,
    `const VERSION = "${version}"`,
  );
  if (next === text)
    throw new Error("no VERSION rewritten in apps/cli/src/version.ts");
  writeFileSync(versionFile, next);
};

const main = (): number => {
  const args = process.argv.slice(2);
  const tag = latestTag();
  if (args.includes("--check")) return check(tag);
  const id = nextRelease(lastRelease(tag), {
    bumpSeries: args.includes("--series-bump"),
  });
  const channel = args.includes("--silent") ? "silent" : "coordinated";
  if (args.includes("--write")) {
    writeRelease(id);
    console.log(
      `wrote ${releaseVersion(id)} to manifests and apps/cli/src/version.ts`,
    );
    return 0;
  }
  console.log(
    JSON.stringify(
      {
        dryRun: true,
        channel,
        version: releaseVersion(id),
        tag: releaseTag(id),
        lastTag: tag,
      },
      null,
      2,
    ),
  );
  return 0;
};

if (import.meta.main) process.exit(main());
