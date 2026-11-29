import { resolveModel } from "@morse/core";
import {
  createTokenSource,
  defaultAuthFile,
  fetchModels,
  requestTurn,
} from "@morse/adapters-codex";

const tokens = createTokenSource(defaultAuthFile());
const models = await fetchModels(tokens);
const model = resolveModel(models, process.env["MORSE_MODEL"]);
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
