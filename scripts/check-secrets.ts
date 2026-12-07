/**
 * Secret-pattern gate over git-tracked files.
 *
 *   bun scripts/check-secrets.ts
 *
 * Only high-confidence token shapes are flagged: private-key blocks
 * and the well-known cloud/token prefixes. Generic assignments such
 * as `password = …` are deliberately not scanned; they false-positive
 * on ordinary code and a real entropy pass belongs in a dedicated
 * scanner, not in a regex list. The patterns here describe shapes,
 * so this file and its test are allowlisted by path.
 */
import { readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { gitTrackedFiles } from "./source-walk";

export type SecretHit = {
  readonly path: string;
  readonly line: number;
  readonly rule: string;
};

const KEY_BLOCK = ["PRIVATE", "KEY"].join(" ");
const PATTERNS: readonly { readonly rule: string; readonly pattern: RegExp }[] =
  [
    {
      rule: "private-key",
      pattern: new RegExp(`-----BEGIN [A-Z ]*${KEY_BLOCK}-----`),
    },
    { rule: "aws-access-key", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
    { rule: "github-token", pattern: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/ },
    {
      rule: "github-pat",
      pattern: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
    },
    {
      rule: "api-key-sk",
      pattern: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}\b/,
    },
    { rule: "slack-token", pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
    { rule: "google-api-key", pattern: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  ];

const ALLOWLISTED = new Set([
  "scripts/check-secrets.ts",
  "scripts/check-secrets.test.ts",
]);

const MAX_BYTES = 1024 * 1024;
const BINARY_EXTENSIONS =
  /\.(png|jpe?g|gif|webp|ico|bmp|woff2?|ttf|otf|eot|pdf|zip|gz|exe|dll|so|dylib|wasm|mp3|mp4|mov)$/i;

/** Every high-confidence secret shape in one text block. */
export function scanText(text: string, path: string): readonly SecretHit[] {
  if (ALLOWLISTED.has(path)) return [];
  const hits: SecretHit[] = [];
  const lines = text.split("\n");
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? "";
    for (const { rule, pattern } of PATTERNS) {
      if (pattern.test(line)) {
        hits.push({ path, line: index + 1, rule });
      }
    }
  }
  return hits;
}

function isBinary(path: string, bytes: Uint8Array): boolean {
  if (BINARY_EXTENSIONS.test(path)) return true;
  const head = bytes.subarray(0, Math.min(bytes.length, 8192));
  return head.includes(0);
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, "..");
  const hits: SecretHit[] = [];
  for (const path of gitTrackedFiles(root)) {
    if (ALLOWLISTED.has(path)) continue;
    const absolute = join(root, path);
    let bytes: Buffer;
    try {
      if (statSync(absolute).size > MAX_BYTES) continue;
      bytes = readFileSync(absolute);
    } catch {
      continue;
    }
    if (isBinary(path, bytes)) continue;
    hits.push(...scanText(bytes.toString("utf8"), path));
  }
  if (hits.length > 0) {
    for (const hit of hits) {
      console.error(`${hit.path}:${hit.line}: ${hit.rule} pattern found`);
    }
    console.error(
      `\n${hits.length} secret-pattern hit(s). Rotate the credential if it is real, then remove it from the tree and history.`,
    );
    process.exit(1);
  }
  console.log("secrets ok (tracked files, high-confidence patterns)");
}
