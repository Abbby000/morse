/**
 * Pure helpers for scripts/verify-stack.ts. Kept separate so the import scan
 * and tsconfig comparison can be unit tested without running the full check.
 */
const importRe =
  /(?:^|\r?\n)[ \t]*(?:import|export)\s[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|(?:^|\r?\n)[ \t]*import\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)|\brequire\(\s*['"]([^'"]+)['"]\s*\)/g;

/** Character ranges occupied by comments and quoted/template strings. */
const ignoredRanges = (source: string): Array<[number, number]> => {
  const ranges: Array<[number, number]> = [];
  let i = 0;
  while (i < source.length) {
    const c = source[i]!;
    if (c === "/" && source[i + 1] === "/") {
      const start = i;
      while (i < source.length && source[i] !== "\n") i++;
      ranges.push([start, i]);
    } else if (c === "/" && source[i + 1] === "*") {
      const start = i;
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/"))
        i++;
      ranges.push([start, Math.min(i + 2, source.length)]);
    } else if (c === "'" || c === '"' || c === "`") {
      const start = i;
      const quote = c;
      i++;
      while (i < source.length) {
        if (source[i] === "\\") {
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      ranges.push([start, i]);
    } else {
      i++;
    }
  }
  return ranges;
};

/** Return bare specifiers from real import/export statements in TypeScript source. */
export const extractSpecifiers = (source: string): string[] => {
  const specifiers: string[] = [];
  const ignored = ignoredRanges(source);
  for (const match of source.matchAll(importRe)) {
    const at = match.index ?? 0;
    if (ignored.some(([start, end]) => at >= start && at < end)) continue;
    const spec = match[1] ?? match[2] ?? match[3] ?? match[4];
    // A package specifier never contains whitespace, braces or a backtick.
    // This rejects text captured from string literals that merely contain "import".
    if (!spec || /[\s{}`]/.test(spec)) continue;
    specifiers.push(spec);
  }
  return specifiers;
};

/** Compare a resolved tsconfig flag with a manifest expectation. */
export const flagsMatch = (actual: unknown, expected: unknown): boolean => {
  const norm = (value: unknown) =>
    String(value)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
  return norm(actual) === norm(expected);
};
