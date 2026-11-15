import { createTokenSource } from "../packages/core/src/internal/auth";
import {
  fetchModels,
  pickDefault,
  contextBudget,
} from "../packages/core/src/internal/models";
import {
  CLIENT_VERSION,
  defaultAuthFile,
} from "../packages/core/src/internal/platform";

const tokens = createTokenSource(defaultAuthFile());
const { bearer, account } = await tokens.access();
console.log("access token acquired:", bearer.length > 0);
console.log("account id present:", account.length > 0);
console.log("client version sent:", CLIENT_VERSION);

const models = await fetchModels(tokens, CLIENT_VERSION);
for (const model of models) {
  console.log(
    `- ${model.slug} (${model.displayName}) priority=${model.priority} ctx=${model.contextWindow} compact=${model.autoCompactTokenLimit} api=${model.supportedInApi} levels=[${model.reasoningLevels.join(",")}] instructions=${model.baseInstructions.length} chars`,
  );
}

const chosen = pickDefault(models);
console.log("default model:", chosen.slug);
console.log("context budget:", contextBudget(chosen));
console.log("base instructions preview:");
console.log(chosen.baseInstructions.slice(0, 600));
