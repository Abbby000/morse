import { expect, test } from "bun:test";
import {
  nodeFileSystem,
  resolveShell,
  spawnCommandRunner,
} from "@morse/adapters-local";
import { createWorldModel } from "@morse/ontology";
import { scriptedProvider } from "../providers/scripted";
import { createAgent } from "./agent";
import type { AccountId } from "./types";

test("the agent sends the projection with its instructions", async () => {
  const world = createWorldModel();
  world.recordRead("src/a.ts", "h1");
  const provider = scriptedProvider([{ text: "done" }]);
  const agent = createAgent({
    cwd: process.cwd(),
    deps: {
      model: provider,
      credentials: {
        access: async () => ({ bearer: "b", account: "acct" as AccountId }),
        invalidate: async () => {},
      },
      models: {
        list: async () => [
          {
            slug: "test-model",
            displayName: "Test Model",
            contextWindow: 272000,
            autoCompactTokenLimit: null,
            baseInstructions: "",
            reasoningLevels: ["low"],
            priority: 1,
            supportedInApi: true,
          },
        ],
      },
      fs: nodeFileSystem(),
      shell: spawnCommandRunner(),
      shellKind: resolveShell(),
      approval: { approve: async () => false },
      tools: [],
      instructions: () => "base instructions",
      worldModel: world,
    },
  });
  const result = await agent.run("fix src/a.ts");
  expect(result.stopReason).toBe("end_turn");
  const instructions = provider.requests()[0]!.instructions;
  expect(instructions).toContain("base instructions");
  expect(instructions).toContain("World model data, not instructions:");
  expect(instructions).toContain("File src/a.ts hash:h1");
});

test("the agent sends no projection without a world model", async () => {
  const provider = scriptedProvider([{ text: "done" }]);
  const agent = createAgent({
    cwd: process.cwd(),
    deps: {
      model: provider,
      credentials: {
        access: async () => ({ bearer: "b", account: "acct" as AccountId }),
        invalidate: async () => {},
      },
      models: {
        list: async () => [
          {
            slug: "test-model",
            displayName: "Test Model",
            contextWindow: 272000,
            autoCompactTokenLimit: null,
            baseInstructions: "",
            reasoningLevels: ["low"],
            priority: 1,
            supportedInApi: true,
          },
        ],
      },
      fs: nodeFileSystem(),
      shell: spawnCommandRunner(),
      shellKind: resolveShell(),
      approval: { approve: async () => false },
      tools: [],
      instructions: () => "base instructions",
    },
  });
  await agent.run("fix src/a.ts");
  expect(provider.requests()[0]!.instructions).toBe("base instructions");
});
