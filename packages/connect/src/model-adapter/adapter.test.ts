import { expect, test } from "bun:test";
import type { AccountId, TurnOutput, TurnRequest } from "@morse/core";
import { providerIdOf } from "../domain";
import type { ProviderAdapter } from "../protocols";
import { createStableProvider } from "./";

const definition = {
  id: providerIdOf("openai"),
  label: "OpenAI",
  protocol: "openai-chat" as const,
  auth: "bearer" as const,
  baseUrl: "https://example.test/v1",
  modelsPath: "/models",
  chatPath: "/chat/completions",
  aliases: [],
  keyHelpUrl: "",
};

const model = {
  externalId: "gpt-test",
  displayName: "GPT Test",
  contextWindow: 8000,
  reasoningLevels: [],
  priority: 1,
  supportedInApi: true,
};

const request: TurnRequest = {
  history: [],
  model: { slug: "openai/gpt-test" },
  effort: "high",
  summaries: false,
  tools: [],
  instructions: "Be brief.",
  cacheKey: "cache",
  bearer: "secret",
  account: "connect:key_test" as AccountId,
  signal: new AbortController().signal,
  onDelta: () => {},
};

const output: TurnOutput = {
  text: "ok",
  calls: [],
  continuation: [],
  usage: { inputTokens: 1, outputTokens: 1 },
};

test("a stable provider routes a turn through the selected adapter", async () => {
  let received: string | undefined;
  const adapter: ProviderAdapter = {
    protocol: "openai-chat",
    async fetchModels() {
      return [model];
    },
    async streamTurn(input) {
      received = input.secret;
      return output;
    },
  };
  const provider = createStableProvider({
    definitions: [definition],
    route: () => ({
      definition,
      model,
      externalId: model.externalId,
      secret: "key",
    }),
    secret: () => "key",
    models: async () => [model],
    adapters: () => adapter,
  });

  expect(await provider.streamTurn(request)).toEqual(output);
  expect(received).toBe("key");
  expect((await provider.list())[0]?.slug).toBe("openai/gpt-test");
});

test("a missing route fails as a provider error", async () => {
  const provider = createStableProvider({
    definitions: [definition],
    route: () => null,
    secret: () => "key",
    models: async () => [model],
  });
  await expect(provider.streamTurn(request)).rejects.toThrow(
    "no stable provider route",
  );
});
