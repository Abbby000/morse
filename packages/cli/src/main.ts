#!/usr/bin/env bun
import { createInterface } from "node:readline/promises";
import type { Interface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { createAgent, listModels, type AgentEvent } from "@morse/core";
import { repl } from "./repl";
import { render, setReasoningVisible } from "./render";
import { createRecorder, replayFile } from "./record";
import { createApprover } from "./approve";

type Options = {
  model?: string;
  effort?: string;
  showModels: boolean;
  yes: boolean;
  reasoning: boolean;
  record?: string;
  replay?: string;
  task: string;
};

function parseArgs(argv: readonly string[]): Options {
  const options: Options = {
    showModels: false,
    yes: false,
    reasoning: false,
    task: "",
  };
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
    if (arg === "--record") {
      const value = argv[index + 1];
      if (value !== undefined) options.record = value;
      index += 1;
      continue;
    }
    if (arg === "--replay") {
      const value = argv[index + 1];
      if (value !== undefined) options.replay = value;
      index += 1;
      continue;
    }
    if (arg === "--models") {
      options.showModels = true;
      continue;
    }
    if (arg === "--yes" || arg === "-y") {
      options.yes = true;
      continue;
    }
    if (arg === "--reasoning") {
      options.reasoning = true;
      continue;
    }
    words.push(arg);
  }
  options.task = words.join(" ").trim();
  return options;
}

const options = parseArgs(process.argv.slice(2));
setReasoningVisible(options.reasoning);

if (options.replay) {
  const count = await replayFile(options.replay);
  process.stdout.write(`\nreplayed ${count} events from ${options.replay}\n`);
  process.exit(0);
}

if (options.showModels) {
  for (const model of await listModels()) {
    process.stdout.write(
      `${model.slug}  ${model.displayName}  ctx=${model.contextWindow}  efforts=${model.reasoningLevels.join(",")}\n`,
    );
  }
  process.exit(0);
}

const session: { reader: Interface | null } = { reader: null };

function ensureReader(): Interface {
  session.reader ??= createInterface({ input: stdin, output: stdout });
  return session.reader;
}

const approve = createApprover({
  yes: options.yes,
  allowed: new Set<string>(),
  ask: (prompt) => ensureReader().question(prompt),
});

const agent = createAgent({
  model: options.model,
  reasoning: options.effort ? { effort: options.effort } : undefined,
  approve,
});

const recorder = options.record
  ? createRecorder(options.record, options.task === "")
  : null;

if (options.task) {
  const onEvent = recorder
    ? (event: AgentEvent) => {
        render(event);
        recorder(event);
      }
    : render;
  try {
    const result = await agent.run(options.task, { onEvent });
    process.exitCode = result.stopReason === "end_turn" ? 0 : 1;
  } finally {
    session.reader?.close();
  }
} else {
  try {
    await repl(agent, ensureReader(), recorder);
  } finally {
    session.reader?.close();
  }
}
