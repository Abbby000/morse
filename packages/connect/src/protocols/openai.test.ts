import { afterEach, expect, test } from "bun:test";
import { MorseError } from "@morse/core/errors";
import type { HistoryItem, ToolSchema, TurnRequest } from "@morse/core";
import type { DiscoveredModel } from "../domain";
import { openAiAdapter } from "./openai";
import type { ProviderDefinition, RoutedTurnRequest } from "./types";

function definition(overrides: {
  id?: string;
  label?: string;
  defaultSecret?: string;
  defaultModelPattern?: RegExp;
}): ProviderDefinition {
  return {
    id: "openai",
    label: "OpenAI",
    protocol: "openai-chat",
    auth: "bearer",
    baseUrl: "https://example.test/v1",
    modelsPath: "/models",
    chatPath: "/chat/completions",
    aliases: [],
    keyHelpUrl: "https://example.test/keys",
    ...overrides,
  } as unknown as ProviderDefinition;
}

const provider = definition({});

const openRouter = definition({
  id: "openrouter",
  label: "OpenRouter",
});

const model: DiscoveredModel = {
  externalId: "gpt-test",
  displayName: "GPT Test",
  contextWindow: 128_000,
  reasoningLevels: [],
  priority: 1,
  supportedInApi: true,
};

type Delta = Parameters<TurnRequest["onDelta"]>[0];
type Seen = { url: string; init: RequestInit };

const seen: Seen[] = [];
const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function stubFetch(handler: () => Response): void {
  seen.length = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    seen.push({ url: String(input), init: init ?? {} });
    return handler();
  }) as unknown as typeof fetch;
}

function bodyAt(index: number): Record<string, unknown> {
  const found = seen[index];
  if (found === undefined) throw new Error(`no request ${index}`);
  return JSON.parse(String(found.init.body)) as Record<string, unknown>;
}

function sse(frames: readonly unknown[]): Response {
  const text = frames
    .map((frame) =>
      typeof frame === "string" ? frame : `data: ${JSON.stringify(frame)}\n\n`,
    )
    .join("");
  return new Response(text, {
    headers: { "content-type": "text/event-stream" },
  });
}

function routed(
  history: readonly HistoryItem[],
  options: {
    tools?: readonly ToolSchema[];
    provider?: ProviderDefinition;
  } = {},
): { input: RoutedTurnRequest; deltas: Delta[] } {
  const deltas: Delta[] = [];
  return {
    deltas,
    input: {
      request: {
        history,
        model: { slug: "openai/gpt-test" },
        effort: "low",
        summaries: false,
        tools: options.tools ?? [],
        instructions: "be brief",
        cacheKey: "test",
        bearer: "openai-secret",
        account: "connect:key_test" as TurnRequest["account"],
        signal: new AbortController().signal,
        onDelta: (delta) => {
          deltas.push(delta);
        },
      },
      provider: options.provider ?? provider,
      model,
      externalId: model.externalId,
      secret: "openai-secret",
    },
  };
}

const readTool: ToolSchema = {
  name: "read_file",
  description: "Read a file",
  parameters: {
    type: "object",
    properties: { path: { type: "string" } },
    required: ["path"],
  },
};

test("encodes system instructions, text, and tools into a chat body", async () => {
  stubFetch(() =>
    sse([{ choices: [{ delta: { content: "ok" } }] }, "data: [DONE]\n\n"]),
  );
  const { input } = routed(
    [
      { role: "user", text: "hello" },
      { role: "assistant", text: "hi there" },
      { role: "summary", text: "did things" },
      { role: "assistant", text: "" },
    ],
    { tools: [readTool] },
  );

  await openAiAdapter.streamTurn(input);

  expect(seen[0]?.url).toBe("https://example.test/v1/chat/completions");
  expect(seen[0]?.init.headers).toMatchObject({
    Authorization: "Bearer openai-secret",
  });
  expect(bodyAt(0)).toEqual({
    model: "gpt-test",
    stream: true,
    messages: [
      { role: "system", content: "be brief" },
      { role: "user", content: "hello" },
      { role: "assistant", content: "hi there" },
      {
        role: "user",
        content: "Summary of the earlier work in this session:\ndid things",
      },
      { role: "assistant", content: "" },
    ],
    tools: [
      {
        type: "function",
        function: {
          name: "read_file",
          description: "Read a file",
          parameters: {
            type: "object",
            properties: { path: { type: "string" } },
            required: ["path"],
          },
        },
      },
    ],
    tool_choice: "auto",
    temperature: 0.2,
    stream_options: { include_usage: true },
  });
});

test("encodes tool rounds as assistant tool_calls and tool messages", async () => {
  stubFetch(() => sse(["data: [DONE]\n\n"]));
  const { input } = routed([
    {
      kind: "tool_round",
      call: { id: "call_1", name: "read_file", args: { path: "a.ts" } },
      result: { ok: true, output: "file contents" },
    },
    {
      kind: "tool_round",
      call: {
        id: "call_2",
        name: "run",
        argsError: "arguments were not valid JSON: nope",
      },
      result: { ok: false, error: "boom" },
    },
  ]);

  await openAiAdapter.streamTurn(input);

  expect(bodyAt(0)["messages"]).toEqual([
    { role: "system", content: "be brief" },
    {
      role: "assistant",
      content: "",
      tool_calls: [
        {
          id: "call_1",
          type: "function",
          function: { name: "read_file", arguments: '{"path":"a.ts"}' },
        },
      ],
    },
    { role: "tool", tool_call_id: "call_1", content: "file contents" },
    {
      role: "assistant",
      content: "",
      tool_calls: [
        {
          id: "call_2",
          type: "function",
          function: { name: "run", arguments: "{}" },
        },
      ],
    },
    { role: "tool", tool_call_id: "call_2", content: "ERROR: boom" },
  ]);
});

test("omits stream_options for providers other than openai", async () => {
  stubFetch(() => sse(["data: [DONE]\n\n"]));
  const { input } = routed([{ role: "user", text: "hello" }], {
    provider: openRouter,
  });

  await openAiAdapter.streamTurn(input);

  expect(bodyAt(0)).not.toHaveProperty("stream_options");
  expect(bodyAt(0)["model"]).toBe("gpt-test");
  expect(bodyAt(0)["tool_choice"]).toBe("auto");
});

test("decodes content, reasoning, tool calls, and usage from the stream", async () => {
  stubFetch(() =>
    sse([
      {
        choices: [{ delta: { content: "Hel", reasoning: "thinking slowly" } }],
        usage: { prompt_tokens: 9, completion_tokens: 1 },
      },
      {
        choices: [
          {
            delta: {
              content: "lo",
              reasoning_content: "still thinking",
              tool_calls: [
                {
                  index: 0,
                  id: "call_1",
                  function: { name: "read_file", arguments: '{"path":' },
                },
                {
                  index: 1,
                  id: "call_2",
                  function: { name: "bad_json", arguments: "{oops" },
                },
              ],
            },
          },
        ],
      },
      {
        choices: [
          {
            delta: {
              tool_calls: [{ index: 0, function: { arguments: '"a.ts"}' } }],
            },
          },
        ],
      },
      "data: [DONE]\n\n",
      { choices: [{ delta: { content: "late" } }] },
    ]),
  );
  const { input, deltas } = routed([{ role: "user", text: "hello" }]);

  const output = await openAiAdapter.streamTurn(input);

  expect(output.text).toBe("Hello");
  expect(deltas).toEqual([
    { kind: "text", text: "Hel" },
    { kind: "reasoning", text: "thinking slowly" },
    { kind: "text", text: "lo" },
    { kind: "reasoning", text: "still thinking" },
  ]);
  expect(output.usage).toEqual({ inputTokens: 9, outputTokens: 1 });
  expect(output.continuation).toEqual([]);
  expect(output.calls[0]).toEqual({
    id: "call_1",
    name: "read_file",
    args: { path: "a.ts" },
  });
  const bad = output.calls[1];
  expect(bad?.id).toBe("call_2");
  expect(bad?.name).toBe("bad_json");
  if (bad === undefined || !("argsError" in bad)) {
    throw new Error("expected an argsError call");
  }
  expect(bad.argsError).toContain("arguments were not valid JSON");
});

test("decodes a later-frame tool call by its index field, not its entry position", async () => {
  stubFetch(() =>
    sse([
      {
        choices: [
          {
            delta: {
              tool_calls: [
                {
                  index: 0,
                  id: "call_1",
                  function: { name: "read_file", arguments: '{"path":' },
                },
              ],
            },
          },
        ],
      },
      {
        choices: [
          {
            delta: {
              tool_calls: [
                {
                  index: 1,
                  id: "call_2",
                  function: { name: "list_files", arguments: "{}" },
                },
              ],
            },
          },
        ],
      },
      {
        choices: [
          {
            delta: {
              tool_calls: [{ index: 0, function: { arguments: '"a.ts"}' } }],
            },
          },
        ],
      },
      "data: [DONE]\n\n",
    ]),
  );
  const { input } = routed([{ role: "user", text: "hello" }]);

  const output = await openAiAdapter.streamTurn(input);

  expect(output.calls[0]).toEqual({
    id: "call_1",
    name: "read_file",
    args: { path: "a.ts" },
  });
  expect(output.calls[1]).toEqual({
    id: "call_2",
    name: "list_files",
    args: {},
  });
});

const catalog = {
  data: [
    {
      id: "gpt-reason",
      context_length: 64_000,
      supported_parameters: ["temperature", "reasoning"],
    },
    { id: "gpt-plain", name: "Plain GPT" },
    { name: "No Id" },
    "junk",
  ],
};

test("maps the model catalog with reasoning detection and defaults", async () => {
  stubFetch(() => Response.json(catalog));

  const models = await openAiAdapter.fetchModels(provider, "openai-secret");

  expect(models).toEqual([
    {
      externalId: "gpt-reason",
      displayName: "gpt-reason",
      contextWindow: 64_000,
      reasoningLevels: ["low", "medium", "high"],
      priority: 1,
      supportedInApi: true,
    },
    {
      externalId: "gpt-plain",
      displayName: "Plain GPT",
      contextWindow: 128_000,
      reasoningLevels: [],
      priority: 2,
      supportedInApi: true,
    },
  ]);
  expect(openAiAdapter.protocol).toBe("openai-chat");
});

test("restricts the catalog to the default model pattern for the default secret", async () => {
  stubFetch(() => Response.json(catalog));
  const free = definition({
    defaultSecret: "free-secret",
    defaultModelPattern: /reason/,
  });

  const restricted = await openAiAdapter.fetchModels(free, "free-secret");
  const unrestricted = await openAiAdapter.fetchModels(free, "user-secret");

  expect(restricted.map((entry) => entry.externalId)).toEqual(["gpt-reason"]);
  expect(unrestricted.map((entry) => entry.externalId)).toEqual([
    "gpt-reason",
    "gpt-plain",
  ]);
});

test("refuses a malformed catalog and a rejected key", async () => {
  stubFetch(() => Response.json({ unexpected: true }));

  const error = await openAiAdapter
    .fetchModels(provider, "openai-secret")
    .catch((cause: unknown) => cause);

  expect(error).toBeInstanceOf(MorseError);
  if (!(error instanceof MorseError)) throw new Error("expected MorseError");
  expect(error.kind).toBe("provider");
  expect(error.message).toContain("OpenAI model catalog had no data array");

  stubFetch(
    () =>
      new Response(JSON.stringify({ error: { message: "bad key" } }), {
        status: 401,
      }),
  );
  const { input } = routed([{ role: "user", text: "hello" }]);
  const refused = await openAiAdapter
    .streamTurn(input)
    .catch((cause: unknown) => cause);
  expect(refused).toBeInstanceOf(MorseError);
  if (!(refused instanceof MorseError)) {
    throw new Error("expected MorseError");
  }
  expect(refused.kind).toBe("auth");
  expect(refused.message).toContain("OpenAI rejected the API key");
});
