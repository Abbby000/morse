export type CodeTone =
  "plain" | "keyword" | "string" | "comment" | "number" | "type";

export type CodeToken = {
  readonly text: string;
  readonly tone: CodeTone;
};

const KEYWORDS: Readonly<Record<string, readonly string[]>> = {
  typescript: [
    "const",
    "let",
    "var",
    "function",
    "return",
    "if",
    "else",
    "for",
    "while",
    "class",
    "interface",
    "type",
    "import",
    "export",
    "from",
    "async",
    "await",
    "new",
    "try",
    "catch",
    "throw",
    "switch",
    "case",
    "default",
    "true",
    "false",
    "null",
    "undefined",
    "void",
    "extends",
    "implements",
  ],
  python: [
    "def",
    "class",
    "return",
    "if",
    "elif",
    "else",
    "for",
    "while",
    "import",
    "from",
    "as",
    "with",
    "try",
    "except",
    "raise",
    "pass",
    "in",
    "not",
    "and",
    "or",
    "True",
    "False",
    "None",
    "lambda",
    "yield",
    "async",
    "await",
  ],
  shell: [
    "if",
    "then",
    "else",
    "fi",
    "for",
    "in",
    "do",
    "done",
    "while",
    "case",
    "esac",
    "function",
    "export",
    "local",
    "return",
    "set",
  ],
};

const ALIASES: Readonly<Record<string, string>> = {
  ts: "typescript",
  tsx: "typescript",
  js: "typescript",
  jsx: "typescript",
  mjs: "typescript",
  cjs: "typescript",
  py: "python",
  sh: "shell",
  bash: "shell",
  zsh: "shell",
};

function keywordSet(language: string | undefined): readonly string[] {
  const name = language?.toLowerCase().trim() ?? "";
  return KEYWORDS[ALIASES[name] ?? name] ?? [];
}

const TOKEN =
  /(\/\/[^\n]*|#[^\n]*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][\w$]*\b)/g;

function classify(value: string, keywords: readonly string[]): CodeTone {
  if (value.startsWith("//") || value.startsWith("#")) return "comment";
  if (/^["'`]/.test(value)) return "string";
  if (/^\d/.test(value)) return "number";
  if (keywords.includes(value)) return "keyword";
  if (/^[A-Z]/.test(value)) return "type";
  return "plain";
}

/**
 * Split one code line into styled tokens. Every character is preserved, so
 * joining the token texts always reproduces the input line.
 */
export function highlightCode(
  line: string,
  language: string | undefined,
): readonly CodeToken[] {
  const keywords = keywordSet(language);
  const tokens: CodeToken[] = [];
  let cursor = 0;
  for (const match of line.matchAll(TOKEN)) {
    const start = match.index ?? 0;
    if (start > cursor) {
      tokens.push({ text: line.slice(cursor, start), tone: "plain" });
    }
    const value = match[0] ?? "";
    tokens.push({ text: value, tone: classify(value, keywords) });
    cursor = start + value.length;
  }
  if (cursor < line.length) {
    tokens.push({ text: line.slice(cursor), tone: "plain" });
  }
  return tokens;
}
