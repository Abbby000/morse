import { createTokenSource } from "../packages/core/src/internal/auth";
import {
  fetchModels,
  resolveModel,
} from "../packages/core/src/internal/models";
import {
  CLIENT_VERSION,
  defaultAuthFile,
} from "../packages/core/src/internal/platform";
import { requestTurn } from "../packages/core/src/internal/provider";

const tokens = createTokenSource(defaultAuthFile());
const models = await fetchModels(tokens, CLIENT_VERSION);
const model = resolveModel(models, "gpt-5.6-luna");
const { bearer, account } = await tokens.access();

const output = await requestTurn({
  history: [{ role: "user", text: "Reply with the single word OK." }],
  model: { slug: model.slug },
  effort: "low",
  summaries: false,
  tools: [],
  instructions: "You are morse, a coding agent. Answer briefly.",
  cacheKey: crypto.randomUUID(),
  bearer,
  account,
  signal: AbortSignal.timeout(120_000),
  onDelta: (delta) => {
    process.stdout.write(
      delta.kind === "text" ? delta.text : `\n[${delta.kind}] ${delta.text}\n`,
    );
  },
});

console.log("\n---");
console.log("text:", JSON.stringify(output.text));
console.log("tool calls:", output.calls.length);
console.log("continuation items:", output.continuation.length);
console.log("usage:", JSON.stringify(output.usage));
