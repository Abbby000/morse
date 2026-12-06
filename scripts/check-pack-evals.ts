import { readFileSync, readdirSync, existsSync, type Dirent } from "node:fs";
import { join } from "node:path";

/**
 * Pack quality gate. Every pack file in the packs directory needs a
 * sibling test file that declares at least one test, and an eval task
 * that mentions the pack. The content checks are deliberately trivial.
 * This gate proves coverage was declared, not that it is good. Running
 * the tests and the evals stays with their own runners.
 *
 * Pack identity comes from the declared `name:` in the pack file, so
 * a file named differently from its pack still gates on the pack name.
 * The file stem is accepted as a mention too, since eval tasks may
 * reference a pack by its module name.
 */

export type ReadFileFn = (path: string) => string | null;

const defaultReadFile: ReadFileFn = (path) => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
};

/** The declared pack name in pack source, or the fallback when absent. */
export function declaredPackName(content: string, fallback: string): string {
  const match = content.match(/\bname:\s*["']([^"']+)["']/);
  return match?.[1] ?? fallback;
}

function declaresTest(content: string): boolean {
  return /\b(?:describe|test|it)\s*\(/.test(content);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function mentions(text: string, needle: string): boolean {
  if (needle === "") return false;
  return new RegExp(`\\b${escapeRegExp(needle)}\\b`).test(text);
}

function collectTsFiles(dir: string, out: string[]): void {
  let entries: Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      collectTsFiles(path, out);
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      out.push(path);
    }
  }
}

/**
 * Check every pack under `packsDir` against `evalsDir`. Returns one
 * violation string per problem found. An empty array is a pass.
 * `readFile` defaults to the filesystem and exists so tests can
 * simulate unreadable files without touching the fixture on disk.
 */
export function checkPackEvals(
  packsDir: string,
  evalsDir: string,
  readFile: ReadFileFn = defaultReadFile,
): string[] {
  let packFiles: string[];
  try {
    packFiles = readdirSync(packsDir)
      .filter(
        (file) =>
          file.endsWith(".ts") &&
          !file.endsWith(".test.ts") &&
          file !== "index.ts",
      )
      .sort();
  } catch {
    return [`packs directory not readable: ${packsDir}`];
  }

  const evalFiles: string[] = [];
  collectTsFiles(evalsDir, evalFiles);
  const evalText = evalFiles.map((file) => readFile(file) ?? "").join("\n");

  const violations: string[] = [];
  for (const file of packFiles) {
    const stem = file.slice(0, -".ts".length);
    const content = readFile(join(packsDir, file));
    if (content === null) {
      violations.push(`${stem}: could not read pack file ${file}`);
      continue;
    }
    const packName = declaredPackName(content, stem);

    const testFile = `${stem}.test.ts`;
    const testPath = join(packsDir, testFile);
    if (!existsSync(testPath)) {
      violations.push(`${stem}: missing test file ${testFile}`);
    } else {
      const testContent = readFile(testPath);
      if (testContent === null) {
        violations.push(`${stem}: could not read test file ${testFile}`);
      } else if (!declaresTest(testContent)) {
        violations.push(`${stem}: test file ${testFile} declares no test`);
      }
    }

    if (!mentions(evalText, packName) && !mentions(evalText, stem)) {
      violations.push(`${stem}: no eval task mentions pack "${packName}"`);
    }
  }
  return violations;
}

if (import.meta.main) {
  const rootDir = process.cwd();
  const packsDir =
    process.argv[2] ??
    join(rootDir, "packages", "core", "src", "ontology", "packs");
  const evalsDir = process.argv[3] ?? join(rootDir, "evals");
  const violations = checkPackEvals(packsDir, evalsDir);
  if (violations.length > 0) {
    console.error("pack eval violations:");
    for (const violation of violations) console.error(`- ${violation}`);
    process.exit(1);
  }
  console.log("pack evals: ok");
}
