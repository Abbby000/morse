import { createTokenSource } from "../packages/core/src/internal/auth";
import {
  fetchModels,
  resolveModel,
} from "../packages/core/src/internal/models";
import {
  CLIENT_VERSION,
  defaultAuthFile,
} from "../packages/core/src/internal/platform";
import {
  requestTurn,
  encodeHistory,
} from "../packages/core/src/internal/provider";
import type { HistoryItem } from "../packages/core/src/internal/types";

const tokens = createTokenSource(defaultAuthFile());
const models = await fetchModels(tokens, CLIENT_VERSION);
const model = resolveModel(models, "gpt-5.6-luna");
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
for (const item of first.continuation) {
  const record = item as Record<string, unknown>;
  console.log(
    "  item type:",
    record.type,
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
