/**
 * Secret-canary gate: a known canary string must appear in no model
 * context, log line, or ledger entry. `scanForSecretCanary` is a pure
 * function over named text blocks: callers pass the captured artifacts
 * (model prompt/context text, log lines, ledger entries) and get back
 * the names of every block that contains the canary.
 *
 * The CLI scans the sample blocks built in-process below, or every file
 * path given as an argument (captured prompt, log or ledger text). It
 * does not capture those artifacts from a run itself, and a pass here
 * does not prove a real secret never leaked anywhere. The default
 * canary is a clearly fake placeholder, replaceable via the
 * MORSE_CANARY environment variable; never put a real secret here.
 */
import { readFileSync } from "node:fs";

export type NamedTextBlock = {
  readonly name: string;
  readonly text: string;
};

export type SecretCanaryHit = {
  readonly block: string;
};

const FALLBACK_CANARY = "CANARY_FAKE_SECRET_PLACEHOLDER_do_not_use";

export function scanForSecretCanary(
  canary: string,
  blocks: readonly NamedTextBlock[],
): SecretCanaryHit[] {
  if (canary.trim() === "") {
    throw new Error("canary secret must not be empty");
  }
  const hits: SecretCanaryHit[] = [];
  for (const block of blocks) {
    if (block.text.includes(canary)) {
      hits.push({ block: block.name });
    }
  }
  return hits;
}

const SAMPLE_BLOCKS: readonly NamedTextBlock[] = [
  {
    name: "model-context/sample",
    text: "system: You are a coding assistant.\nuser: hello, please summarize this file.",
  },
  {
    name: "log/sample",
    text: "INFO run started\nINFO tool read src/index.ts",
  },
  {
    name: "ledger/sample",
    text: "entry 1: session started",
  },
];

if (import.meta.main) {
  const canary = process.env["MORSE_CANARY"] ?? FALLBACK_CANARY;
  const paths = process.argv.slice(2);
  let hits: SecretCanaryHit[];
  try {
    const blocks: readonly NamedTextBlock[] =
      paths.length === 0
        ? SAMPLE_BLOCKS
        : paths.map((path) => ({ name: path, text: readFileSync(path, "utf8") }));
    hits = scanForSecretCanary(canary, blocks);
  } catch (error) {
    console.error(
      `secret canary: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  }
  if (hits.length > 0) {
    console.error("secret canary found in:");
    for (const hit of hits) console.error(`- ${hit.block}`);
    process.exit(1);
  }
  console.log("secret canary: ok");
}
