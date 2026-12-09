/**
 * Decides whether a shell command needs a human to approve it.
 *
 * Deny by default. A command is auto-approved only when every segment is a
 * known read-only command with no flag that writes, and the command contains
 * no unquoted redirect or substitution. Anything the parser cannot understand
 * asks. Interpreters and version control tools can execute arbitrary code, so
 * they always ask, even when the command looks harmless.
 */
import type { ApprovalRequest } from "./types";

export { type ApprovalRequest };

const READ_ONLY_COMMANDS = new Set([
  "awk",
  "basename",
  "cat",
  "cksum",
  "cmp",
  "column",
  "comm",
  "cut",
  "date",
  "df",
  "diff",
  "dirname",
  "du",
  "echo",
  "fd",
  "file",
  "find",
  "grep",
  "head",
  "jq",
  "ls",
  "nl",
  "od",
  "printenv",
  "pwd",
  "realpath",
  "rg",
  "sed",
  "sort",
  "stat",
  "tail",
  "tr",
  "tree",
  "type",
  "uniq",
  "wc",
  "where",
  "which",
  "xxd",
]);

const MUTATING_COMMANDS = new Set([
  "chmod",
  "chown",
  "cp",
  "dd",
  "mkdir",
  "mv",
  "rm",
  "tee",
  "touch",
  "truncate",
  "xargs",
]);

const WRAPPER_COMMANDS = new Set([
  "builtin",
  "command",
  "doas",
  "env",
  "exec",
  "nice",
  "nohup",
  "sudo",
  "time",
]);

/** Longer operators first, so `&&` is not read as two `&` and `|&` as a pipe. */
const SPLIT_OPERATORS = ["&&", "||", "|&", "|", ";", "\n", "&"] as const;

const ENV_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;

const FIND_WRITE_FLAGS = new Set([
  "-delete",
  "-exec",
  "-execdir",
  "-ok",
  "-okdir",
  "-fls",
  "-fprint",
  "-fprint0",
  "-fprintf",
]);

type Scan = {
  segments: string[];
  /** An unquoted redirect or substitution runs something the allowlist cannot see. */
  unsafe: boolean;
  /** An unclosed quote or a trailing backslash means the parser lost the text. */
  unterminated: boolean;
};

/** Splits a command into the parts the shell would run separately. */
export function splitSegments(command: string): string[] {
  return scan(command).segments;
}

export function needsApproval(command: string): boolean {
  const { segments, unsafe, unterminated } = scan(command.trim());
  if (unsafe || unterminated || segments.length === 0) return true;

  return segments.some((segment) => {
    const found = commandOf(segment);
    if (found === null) return true;
    if (found.qualified) return true;
    if (MUTATING_COMMANDS.has(found.word)) return true;
    if (!READ_ONLY_COMMANDS.has(found.word)) return true;

    const writes = MUTATING_FLAGS[found.word];
    return writes !== undefined && found.args.some(writes);
  });
}

function scan(command: string): Scan {
  const segments: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  let unsafe = false;
  let unterminated = false;

  const push = () => {
    const segment = current.trim();
    if (segment.length > 0) segments.push(segment);
    current = "";
  };

  for (let index = 0; index < command.length; index += 1) {
    const char = command.charAt(index);

    if (quote) {
      if (quote === '"' && char === "\\" && index + 1 < command.length) {
        current += char + command.charAt(index + 1);
        index += 1;
        continue;
      }
      current += char;
      if (quote === '"') {
        if (char === "`" || (char === "$" && command[index + 1] === "(")) {
          unsafe = true;
        }
      }
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }
    if (char === "\\") {
      if (index + 1 >= command.length) {
        unterminated = true;
        break;
      }
      current += char + command.charAt(index + 1);
      index += 1;
      continue;
    }

    if (char === ">" || char === "`") unsafe = true;
    if (char === "<" && command[index + 1] === "(") unsafe = true;
    if (char === "$" && command[index + 1] === "(") unsafe = true;

    const operator = SPLIT_OPERATORS.find((candidate) =>
      command.startsWith(candidate, index),
    );
    if (operator !== undefined) {
      push();
      index += operator.length - 1;
      continue;
    }
    current += char;
  }

  if (quote !== null) unterminated = true;
  push();
  return { segments, unsafe, unterminated };
}

type Command = {
  word: string;
  args: string[];
  /** A path-qualified command such as `./ls` is not trusted by its name alone. */
  qualified: boolean;
};

/**
 * The command a segment actually runs, after stripping leading assignments and
 * wrapper commands. Returns null when nothing is left to classify.
 */
function commandOf(segment: string): Command | null {
  const tokens = tokenize(segment);
  let index = 0;

  for (;;) {
    while (index < tokens.length && ENV_ASSIGNMENT.test(tokens[index] ?? ""))
      index += 1;

    const token = tokens[index];
    if (token === undefined) return null;

    const base = baseName(token);
    if (!WRAPPER_COMMANDS.has(base)) {
      return {
        word: base,
        args: tokens.slice(index + 1),
        qualified: token !== base,
      };
    }

    index += 1;
    // A wrapper's own flags belong to the wrapper. A flag that takes a value
    // leaves its value as the next word, which then asks instead of guessing.
    while (index < tokens.length && (tokens[index] ?? "").startsWith("-")) {
      index += 1;
    }
  }
}

function tokenize(segment: string): string[] {
  const words = segment.match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
  return words.map(stripQuotes);
}

function stripQuotes(word: string): string {
  if (word.length < 2) return word;
  const first = word[0];
  const last = word[word.length - 1];
  if ((first === '"' && last === '"') || (first === "'" && last === "'"))
    return word.slice(1, -1);
  return word;
}

function baseName(word: string): string {
  const parts = word.split(/[\\/]/);
  return (parts[parts.length - 1] ?? word).toLowerCase();
}

type FlagCheck = (token: string) => boolean;

/** A short option, alone or in a cluster, such as `-i`, `-i.bak`, or `-ni`. */
function shortFlag(letter: string): FlagCheck {
  return (token) =>
    token.length > 1 &&
    token[0] === "-" &&
    token[1] !== "-" &&
    token.slice(1).includes(letter);
}

const MUTATING_FLAGS: Record<string, FlagCheck> = {
  sed: (token) =>
    token === "--in-place" ||
    token.startsWith("--in-place=") ||
    shortFlag("i")(token),
  find: (token) => FIND_WRITE_FLAGS.has(token),
  sort: (token) =>
    token === "--output" ||
    token.startsWith("--output=") ||
    shortFlag("o")(token),
};

export type ScopedApprovalGrant = {
  pattern: string;
  grantedAt: number;
  expiresAt: number;
};

export type ScopedApprovals = {
  grant(pattern: string, ttlMs: number): ScopedApprovalGrant;
  allows(command: string, at?: number): boolean;
  prune(): void;
  ledger(): ScopedApprovalGrant[];
};

/** The scope pattern for a command. The first segment, first two tokens. */
export function approvalPattern(command: string): string {
  const segment = splitSegments(command)[0];
  if (segment === undefined) return "";
  return tokenize(segment).slice(0, 2).join(" ");
}

/**
 * Scoped allow-always approvals with expiry.
 *
 * A grant allows a command when the grant pattern equals the command pattern
 * and the current time is before the grant expiry. Expired grants are removed
 * on read. The ledger is the current grant records, and an audit trail for
 * those grants.
 */
export function createScopedApprovals(options?: {
  now?: () => number;
  /**
   * The scope pattern for a command. Defaults to `approvalPattern`. A host
   * with a stricter matcher (for example one that refuses chained commands)
   * supplies its own. An empty pattern never matches.
   */
  patternOf?: (command: string) => string;
}): ScopedApprovals {
  const now = options?.now ?? Date.now;
  const patternOf = options?.patternOf ?? approvalPattern;
  let grants: ScopedApprovalGrant[] = [];

  const pruneExpired = (at: number) => {
    grants = grants.filter((grant) => at < grant.expiresAt);
  };

  return {
    grant(pattern, ttlMs) {
      const grantedAt = now();
      const record: ScopedApprovalGrant = {
        pattern,
        grantedAt,
        expiresAt: grantedAt + ttlMs,
      };
      grants.push(record);
      return { ...record };
    },
    allows(command, at) {
      const current = at ?? now();
      pruneExpired(current);
      const pattern = patternOf(command);
      if (pattern === "") return false;
      return grants.some((grant) => grant.pattern === pattern);
    },
    prune() {
      pruneExpired(now());
    },
    ledger() {
      pruneExpired(now());
      return grants.map((grant) => ({ ...grant }));
    },
  };
}
