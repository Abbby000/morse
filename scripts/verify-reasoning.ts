import type { HistoryItem } from "@morse/core";
import { resolveModel } from "@morse/core";
import {
  createTokenSource,
  defaultAuthFile,
  encodeHistory,
  fetchModels,
  requestTurn,
} from "@morse/adapters-codex";

const tokens = createTokenSource(defaultAuthFile());
const models = await fetchModels(tokens);
const model = resolveModel(models, process.env["MORSE_MODEL"]);
const { bearer, account } = await tokens.access();

const base = {
  model: { slug: model.slug },
  effort: "high",
  summaries: false,
  tools: [],
  instructions: "You are morse, a coding agent.",
  cacheKey: crypto.randomUUID(),
  bearer,
  account,
  signal: AbortSignal.timeout(180_000),
  onDelta: () => {},
};

const history: HistoryItem[] = [
  {
    role: "user",
    text: "What is 17 * 23? Think it through, then give just the number.",
  },
];

const first = await requestTurn({ ...base, history });
console.log("--- turn 1 ---");
console.log("text:", JSON.stringify(first.text));
console.log("continuation items:", first.continuation.length);
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

for (const item of first.continuation) {
  if (!isRecord(item)) {
    console.log("  item:", typeof item);
    continue;
  }
  const record = item;
  console.log(
    "  item type:",
    record["type"],
    "keys:",
    Object.keys(record).join(","),
  );
}

const withoutReasoning: HistoryItem[] = [
  {
    role: "user",
    text: "What is 17 * 23? Think it through, then give just the number.",
  },
  { role: "assistant", text: first.text },
];

const withReasoning: HistoryItem[] = [
  {
    role: "user",
    text: "What is 17 * 23? Think it through, then give just the number.",
  },
  { role: "assistant", text: first.text, continuation: first.continuation },
];

for (const [label, variant] of [
  ["without reasoning items", withoutReasoning],
  ["with reasoning items", withReasoning],
] as const) {
  try {
    const turn = await requestTurn({ ...base, history: variant });
    console.log(`--- turn 2 (${label}) --- ok`);
    console.log("text:", JSON.stringify(turn.text));
    console.log("encoded items:", encodeHistory(variant).length);
  } catch (error) {
    console.log(`--- turn 2 (${label}) --- failed`);
    console.log(String(error));
  }
}
