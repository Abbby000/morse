import { createAgent, listModels } from "@morse/core";
import { repl } from "./repl";
import { render } from "./render";

type Options = {
  model?: string;
  effort?: string;
  showModels: boolean;
  task: string;
};

function parseArgs(argv: readonly string[]): Options {
  const options: Options = { showModels: false, task: "" };
  const words: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) continue;
    if (arg === "--model") {
      const value = argv[index + 1];
      if (value !== undefined) options.model = value;
      index += 1;
      continue;
    }
    if (arg === "--think") {
      const value = argv[index + 1];
      if (value !== undefined) options.effort = value;
      index += 1;
      continue;
    }
    if (arg === "--models") {
      options.showModels = true;
      continue;
    }
    words.push(arg);
  }
  options.task = words.join(" ").trim();
  return options;
}

const options = parseArgs(process.argv.slice(2));

if (options.showModels) {
  for (const model of await listModels()) {
    process.stdout.write(
      `${model.slug}  ${model.displayName}  ctx=${model.contextWindow}  efforts=${model.reasoningLevels.join(",")}\n`,
    );
  }
  process.exit(0);
}

const agent = createAgent({
  model: options.model,
  reasoning: options.effort ? { effort: options.effort } : undefined,
});

if (options.task) {
  const result = await agent.run(options.task, { onEvent: render });
  process.stdout.write("\n");
  process.exitCode = result.stopReason === "end_turn" ? 0 : 1;
} else {
  await repl(agent);
}
