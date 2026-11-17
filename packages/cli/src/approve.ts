import type { ApprovalRequest } from "@morse/core";

export type Approver = (request: ApprovalRequest) => Promise<boolean>;

/**
 * How "always allow this session" remembers a command.
 *
 * Remembering the exact string means the same question comes back for every
 * variant of a command. Allowing `bun test` once does not allow `bun test
 * src/`, so the agent asks again and again for what the human already agreed
 * to. The session therefore remembers a pattern.
 *
 * The pattern is the leading part of the command:
 *
 *   - the command word,
 *   - any option flags that follow it,
 *   - the first word after that which is not an option.
 *
 * An option is not a word. `bun test src/` has the words `bun` and `test`, so
 * the pattern is `bun test`, which also covers `bun test src/` and
 * `bun test --watch`. `rm -rf dist` has the words `rm` and `dist`, so the
 * pattern is `rm -rf dist`: the flag is kept, because the pattern stays a
 * literal prefix of the command it came from, and `rm -rf src` is a different
 * pattern, so deleting things stays deliberate.
 *
 * Two more rules keep a pattern from covering more than the human meant:
 *
 *   - A pattern matches on a word boundary, so `bun test` never matches
 *     `bun testfoo`.
 *   - A pattern with only one word matches that command exactly, so a bare
 *     `rm` never covers `rm -rf /`.
 *   - A pattern covers one command. `rm -rf dist` does not cover
 *     `rm -rf dist && curl example.com`, so a chained command is always asked
 *     for.
 */

const OPERATORS = ["&&", "||", "|", ";", "\n"];

/** A word of a command, with its position in the original text. */
type Word = { text: string; start: number; end: number };

function isSpace(char: string): boolean {
  return char === " " || char === "\t" || char === "\n" || char === "\r";
}

/** An option is a word that starts with a dash. */
function isOption(word: string): boolean {
  return word.startsWith("-") && word.length > 1;
}

/** Splits a command on shell operators, respecting quotes and escapes. */
export function splitSegments(command: string): string[] {
  const segments: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;

  for (let index = 0; index < command.length; index += 1) {
    const char = command[index]!;

    if (quote) {
      current += char;
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }
    if (char === "\\" && index + 1 < command.length) {
      current += char + command[index + 1]!;
      index += 1;
      continue;
    }

    const operator = OPERATORS.find((candidate) =>
      command.startsWith(candidate, index),
    );
    if (operator) {
      if (current.trim().length > 0) segments.push(current.trim());
      current = "";
      index += operator.length - 1;
      continue;
    }
    current += char;
  }
  if (current.trim().length > 0) segments.push(current.trim());
  return segments;
}

/** Splits text into words, keeping the quotes and the position of each word. */
function words(text: string): Word[] {
  const found: Word[] = [];
  let index = 0;

  while (index < text.length) {
    while (index < text.length && isSpace(text[index]!)) index += 1;
    if (index >= text.length) break;

    const start = index;
    let quote: '"' | "'" | null = null;
    while (index < text.length) {
      const char = text[index]!;
      if (quote) {
        if (char === quote) quote = null;
        index += 1;
        continue;
      }
      if (char === '"' || char === "'") {
        quote = char;
        index += 1;
        continue;
      }
      if (char === "\\" && index + 1 < text.length) {
        index += 2;
        continue;
      }
      if (isSpace(char)) break;
      index += 1;
    }
    found.push({ text: text.slice(start, index), start, end: index });
  }

  return found;
}

/** The words of a pattern that are not options. */
function wordCount(pattern: string): number {
  return words(pattern).filter((word) => !isOption(word.text)).length;
}

/**
 * The pattern a command is remembered by. See the note at the top of the file.
 */
export function commandPattern(command: string): string {
  const segment = splitSegments(command)[0];
  if (segment === undefined) return "";

  const parts = words(segment);
  const commandWord = parts[0];
  if (commandWord === undefined) return "";

  let end = commandWord.end;
  let index = 1;

  // Options right after the command word belong to it, so `rm -rf dist` keeps
  // its flag and stays a literal prefix of the command.
  while (index < parts.length && isOption(parts[index]!.text)) {
    end = parts[index]!.end;
    index += 1;
  }

  // The first word that is not an option is the second word of the command.
  if (index < parts.length && !isOption(parts[index]!.text)) {
    end = parts[index]!.end;
  }

  return segment.slice(0, end).trim();
}

/** Whether a command is covered by a stored pattern. */
export function matchesPattern(command: string, pattern: string): boolean {
  if (pattern.length === 0) return false;

  const segments = splitSegments(command);
  if (segments.length !== 1) return false;
  const segment = segments[0]!;

  // One word means one command. A bare `rm` must not cover `rm -rf /`.
  if (wordCount(pattern) < 2) return segment === pattern;

  if (!segment.startsWith(pattern)) return false;
  const next = segment[pattern.length];
  return next === undefined || isSpace(next);
}

function matchesAny(command: string, patterns: ReadonlySet<string>): boolean {
  for (const pattern of patterns) {
    if (matchesPattern(command, pattern)) return true;
  }
  return false;
}

export function createApprover(options: {
  yes: boolean;
  /** The patterns the session already agreed to. */
  allowedPatterns: Set<string>;
  ask: (prompt: string) => Promise<string>;
}): Approver {
  return async (request) => {
    if (options.yes) return true;
    if (matchesAny(request.command, options.allowedPatterns)) return true;

    const pattern = commandPattern(request.command);
    let answer: string;
    try {
      answer = (
        await options.ask(
          `\nThe agent wants to run:\n  ${request.command}\nin ${request.cwd}\nAllow? [y] once  [a] always "${pattern}" this session  [n] deny `,
        )
      ).trim();
    } catch {
      return false;
    }
    answer = answer.toLowerCase();

    if (answer === "a") {
      options.allowedPatterns.add(pattern);
      return true;
    }
    return answer === "y" || answer === "yes";
  };
}
