/**
 * Version handshake. Compares the peer profile with the local protocol using
 * SemVer 2.0.0 rules read from https://semver.org/spec/v2.0.0.html.
 * A different major version is incompatible and closes the connection.
 */
import {
  PROTOCOL_VERSION,
  type HandshakeRejection,
  type HandshakeResult,
  type SessionProfile,
} from "./session";

export const APPROVE_MODES = ["sync", "async", "none"] as const;
const CEILINGS = ["read-only", "propose", "apply", "autonomous"] as const;

const refuse = (code: number, message: string): HandshakeRejection => ({
  accepted: false,
  code,
  message,
});

type SemVer = {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly prerelease: readonly (number | string)[];
};

type Comparator = {
  readonly op: ">" | ">=" | "<" | "<=" | "=";
  readonly version: SemVer;
};

type PartialVersion = {
  readonly specified: number;
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly prerelease: readonly (number | string)[];
};

const isWildcard = (part: string): boolean =>
  part === "x" || part === "X" || part === "*";

const parsePrerelease = (
  text: string | undefined,
): readonly (number | string)[] | null => {
  if (text === undefined) return [];
  const parts = text.split(".");
  if (parts.some((part) => part === "")) return null;
  return parts.map((part) => (/^\d+$/.test(part) ? Number(part) : part));
};

const makeVersion = (
  major: number,
  minor: number,
  patch: number,
  prerelease: readonly (number | string)[] = [],
): SemVer => ({ major, minor, patch, prerelease });

const parseVersion = (value: string): SemVer | null => {
  const match =
    /^\s*v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?\s*$/.exec(
      value,
    );
  if (!match) return null;
  const prerelease = parsePrerelease(match[4]);
  if (!prerelease) return null;
  return makeVersion(
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    prerelease,
  );
};

const comparePrereleaseIdentifiers = (
  left: number | string,
  right: number | string,
): number => {
  if (typeof left === "number" && typeof right === "number")
    return left - right;
  if (typeof left === "number") return -1;
  if (typeof right === "number") return 1;
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
};

const compareVersion = (left: SemVer, right: SemVer): number => {
  if (left.major !== right.major) return left.major - right.major;
  if (left.minor !== right.minor) return left.minor - right.minor;
  if (left.patch !== right.patch) return left.patch - right.patch;
  if (left.prerelease.length === 0 && right.prerelease.length === 0) return 0;
  if (left.prerelease.length === 0) return 1;
  if (right.prerelease.length === 0) return -1;
  const length = Math.min(left.prerelease.length, right.prerelease.length);
  for (let i = 0; i < length; i++) {
    const leftId = left.prerelease[i];
    const rightId = right.prerelease[i];
    if (leftId === undefined || rightId === undefined) break;
    const order = comparePrereleaseIdentifiers(leftId, rightId);
    if (order !== 0) return order;
  }
  return left.prerelease.length - right.prerelease.length;
};

const parsePartial = (text: string): PartialVersion | null => {
  const match =
    /^v?([0-9xX*]+(?:\.[0-9xX*]+){0,2})(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(
      text,
    );
  if (!match) return null;
  const versionText = match[1];
  if (versionText === undefined) return null;
  const parts = versionText.split(".");
  const numbers = parts.map((part) => (isWildcard(part) ? null : Number(part)));
  const firstWildcard = numbers.indexOf(null);
  const prerelease = parsePrerelease(match[2]);
  if (!prerelease) return null;
  return {
    specified: firstWildcard === -1 ? parts.length : firstWildcard,
    major: numbers[0] ?? 0,
    minor: numbers[1] ?? 0,
    patch: numbers[2] ?? 0,
    prerelease,
  };
};

const filledVersion = (partial: PartialVersion): SemVer =>
  makeVersion(partial.major, partial.minor, partial.patch);

const baseVersion = (partial: PartialVersion): SemVer =>
  makeVersion(partial.major, partial.minor, partial.patch, partial.prerelease);

const at = (op: Comparator["op"], version: SemVer): Comparator => ({
  op,
  version,
});

const between = (lower: SemVer, upper: SemVer): Comparator[] => [
  at(">=", lower),
  at("<", upper),
];

const nextMajor = (partial: PartialVersion): SemVer =>
  makeVersion(partial.major + 1, 0, 0);

const nextMinor = (partial: PartialVersion): SemVer =>
  makeVersion(partial.major, partial.minor + 1, 0);

const NOTHING: readonly Comparator[] = [at("<", makeVersion(0, 0, 0, [0]))];

const expandExact = (partial: PartialVersion): readonly Comparator[] => {
  if (partial.specified === 0) return [];
  if (partial.specified === 1)
    return between(filledVersion(partial), nextMajor(partial));
  if (partial.specified === 2)
    return between(filledVersion(partial), nextMinor(partial));
  return [at("=", baseVersion(partial))];
};

const expandGreater = (partial: PartialVersion): readonly Comparator[] => {
  if (partial.specified === 0) return NOTHING;
  if (partial.specified === 1) return [at(">=", nextMajor(partial))];
  if (partial.specified === 2) return [at(">=", nextMinor(partial))];
  return [at(">", baseVersion(partial))];
};

const expandLessEqual = (partial: PartialVersion): readonly Comparator[] => {
  if (partial.specified === 0) return [];
  if (partial.specified === 1) return [at("<", nextMajor(partial))];
  if (partial.specified === 2) return [at("<", nextMinor(partial))];
  return [at("<=", baseVersion(partial))];
};

const expandTilde = (partial: PartialVersion): readonly Comparator[] => {
  if (partial.specified === 0) return [];
  if (partial.specified === 1)
    return between(filledVersion(partial), nextMajor(partial));
  if (partial.specified === 2)
    return between(filledVersion(partial), nextMinor(partial));
  return between(baseVersion(partial), nextMinor(partial));
};

const caretUpper = (partial: PartialVersion): SemVer => {
  if (partial.major > 0) return nextMajor(partial);
  if (partial.minor > 0) return nextMinor(partial);
  return makeVersion(0, 0, partial.patch + 1);
};

const expandCaret = (partial: PartialVersion): readonly Comparator[] => {
  if (partial.specified === 0) return [];
  if (partial.specified === 1)
    return between(filledVersion(partial), nextMajor(partial));
  if (partial.specified === 2) {
    const upper = partial.major > 0 ? nextMajor(partial) : nextMinor(partial);
    return between(filledVersion(partial), upper);
  }
  return between(baseVersion(partial), caretUpper(partial));
};

const expandToken = (
  op: string,
  partial: PartialVersion,
): readonly Comparator[] | null => {
  switch (op) {
    case "":
    case "=":
      return expandExact(partial);
    case ">":
      return expandGreater(partial);
    case ">=":
      return [at(">=", baseVersion(partial))];
    case "<":
      if (partial.specified === 0) return NOTHING;
      return [at("<", baseVersion(partial))];
    case "<=":
      return expandLessEqual(partial);
    case "~":
      return expandTilde(partial);
    case "^":
      return expandCaret(partial);
    default:
      return null;
  }
};

const testComparator = (version: SemVer, comparator: Comparator): boolean => {
  const order = compareVersion(version, comparator.version);
  switch (comparator.op) {
    case "=":
      return order === 0;
    case ">":
      return order > 0;
    case ">=":
      return order >= 0;
    case "<":
      return order < 0;
    case "<=":
      return order <= 0;
  }
};

/**
 * Dependency-free SemVer range check for exact, caret, tilde, comparison,
 * wildcard, and space-separated AND ranges. Exported for tests in this
 * package. The package index does not re-export it.
 */
export function semverSatisfies(version: string, range: string): boolean {
  const parsed = parseVersion(version);
  if (!parsed) return false;
  const normalized = range.trim().replace(/(>=|<=|>|<|=|\^|~)\s+/g, "$1");
  const comparators: Comparator[] = [];
  for (const token of normalized.split(/\s+/).filter(Boolean)) {
    const match = /^(>=|<=|>|<|=|\^|~)?(.*)$/.exec(token);
    const tokenText = match?.[2];
    const partial = tokenText !== undefined ? parsePartial(tokenText) : null;
    if (!match || !partial) return false;
    const expanded = expandToken(match[1] ?? "", partial);
    if (!expanded) return false;
    comparators.push(...expanded);
  }
  if (!comparators.every((comparator) => testComparator(parsed, comparator)))
    return false;
  if (parsed.prerelease.length > 0)
    return comparators.some(
      (comparator) =>
        comparator.version.prerelease.length > 0 &&
        comparator.version.major === parsed.major &&
        comparator.version.minor === parsed.minor &&
        comparator.version.patch === parsed.patch,
    );
  return true;
}

/** Accept versions with the same major as the local protocol. */
export function negotiate(
  profile: SessionProfile,
): HandshakeResult | HandshakeRejection {
  if (
    typeof profile?.protocolVersion !== "string" ||
    typeof profile?.approve !== "string" ||
    !APPROVE_MODES.includes(profile.approve) ||
    typeof profile?.policyCeiling !== "string" ||
    !CEILINGS.includes(profile.policyCeiling)
  )
    return refuse(-32600, "Invalid Request: bad session profile");

  const major = PROTOCOL_VERSION.split(".")[0];
  const range = `>=${major}.0.0 <${Number(major) + 1}.0.0`;
  const compatible = semverSatisfies(profile.protocolVersion, range);
  if (!compatible)
    return refuse(
      -32001,
      `protocol version ${profile.protocolVersion} is incompatible`,
    );

  return { accepted: true, profile };
}
