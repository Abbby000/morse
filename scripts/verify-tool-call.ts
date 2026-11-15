import { readdirSync } from "node:fs";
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
  type ToolSchema,
} from "../packages/core/src/internal/provider";
import type { HistoryItem } from "../packages/core/src/internal/types";

const listFiles: ToolSchema = {
  name: "list_files",
  description:
    "List the files in a directory. Use it to see what exists before doing anything else.",
  parameters: {
    type: "object",
    properties: { path: { type: "string", description: "directory to list" } },
    required: ["path"],
  },
};

const tokens = createTokenSource(defaultAuthFile());
const models = await fetchModels(tokens, CLIENT_VERSION);
const model = resolveModel(models, "gpt-5.6-luna");
const { bearer, account } = await tokens.access();

const history: HistoryItem[] = [
  {
    role: "user",
    text: "Call the list_files tool with path '.' and then tell me which files are in the directory.",
  },
];

const first = await requestTurn({
  history,
  model: { slug: model.slug },
  effort: "low",
  summaries: false,
  tools: [listFiles],
  instructions: "You are morse, a coding agent. Use the tools you are given.",
  cacheKey: crypto.randomUUID(),
  bearer,
  account,
  signal: AbortSignal.timeout(120_000),
  onDelta: (delta) => {
    if (delta.kind === "text") process.stdout.write(delta.text);
  },
});

console.log("\n--- turn 1 ---");
console.log("tool calls:", first.calls.length);
for (const call of first.calls) {
  console.log("call:", JSON.stringify(call));
}

if (first.calls.length === 0) {
  console.log(
    "the model did not request a tool, so the round trip cannot be proved this run",
  );
  process.exit(0);
}

const call = first.calls[0]!;
const listing = readdirSync(".").join("\n");
history.push({
  role: "assistant",
  text: first.text,
  continuation: first.continuation,
});
history.push({
  kind: "tool_round",
  call,
  result: { ok: true, output: listing },
});

const second = await requestTurn({
  history,
  model: { slug: model.slug },
  effort: "low",
  summaries: false,
  tools: [listFiles],
  instructions: "You are morse, a coding agent. Use the tools you are given.",
  cacheKey: crypto.randomUUID(),
  bearer,
  account,
  signal: AbortSignal.timeout(120_000),
  onDelta: (delta) => {
    if (delta.kind === "text") process.stdout.write(delta.text);
  },
});

console.log("\n--- turn 2 ---");
console.log("text:", JSON.stringify(second.text));
console.log("tool calls:", second.calls.length);
console.log("usage:", JSON.stringify(second.usage));
