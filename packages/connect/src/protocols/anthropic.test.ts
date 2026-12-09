import { afterEach, expect, test } from "bun:test";
import { MorseError } from "@morse/core/errors";
import type { HistoryItem, ToolSchema, TurnRequest } from "@morse/core";
import type { DiscoveredModel } from "../domain";
import { anthropicAdapter } from "./anthropic";
import type { ProviderDefinition, RoutedTurnRequest } from "./types";

const provider = {
  id: "claude",
  label: "Claude",
  protocol: "anthropic-messages",
  auth: "x-api-key",
  baseUrl: "https://example.test/v1",
  modelsPath: "/models",
  chatPath: "/messages",
  aliases: [],
  keyHelpUrl: "https://example.test/keys",
} as unknown as ProviderDefinition;

const model: DiscoveredModel = {
  externalId: "claude-test",
  displayName: "Claude Test",
  contextWindow: 8_000,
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
    contextWindow?: number;
  } = {},
): { input: RoutedTurnRequest; deltas: Delta[] } {
  const deltas: Delta[] = [];
  return {
    deltas,
    input: {
      request: {
        history,
        model: { slug: "claude/claude-test" },
        effort: "low",
        summaries: false,
        tools: options.tools ?? [],
        instructions: "be brief",
        cacheKey: "test",
        bearer: "claude-secret",
        account: "connect:key_test" as TurnRequest["account"],
        signal: new AbortController().signal,
        onDelta: (delta) => {
          deltas.push(delta);
        },
      },
      provider,
      model: {
        ...model,
        contextWindow: options.contextWindow ?? model.contextWindow,
      },
      externalId: model.externalId,
      secret: "claude-secret",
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

test("encodes text, system instructions, and tools into a messages body", async () => {
  stubFetch(() =>
    sse([
      {
        type: "content_block_delta",
        delta: { type: "text_delta", text: "ok" },
      },
    ]),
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

  await anthropicAdapter.streamTurn(input);

  expect(seen[0]?.url).toBe("https://example.test/v1/messages");
  expect(seen[0]?.init.headers).toMatchObject({
    "x-api-key": "claude-secret",
    "anthropic-version": "2023-06-01",
  });
  expect(bodyAt(0)).toEqual({
    model: "claude-test",
    max_tokens: 2000,
    stream: true,
    system: "be brief",
    messages: [
      { role: "user", content: [{ type: "text", text: "hello" }] },
      { role: "assistant", content: [{ type: "text", text: "hi there" }] },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "Summary of the earlier work in this session:\ndid things",
          },
        ],
      },
      { role: "assistant", content: [] },
    ],
    tools: [
      {
        name: "read_file",
        description: "Read a file",
        input_schema: {
          type: "object",
          properties: { path: { type: "string" } },
          required: ["path"],
        },
      },
    ],
  });
});

test("encodes tool rounds as tool_use and tool_result messages", async () => {
  stubFetch(() => sse([]));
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

  await anthropicAdapter.streamTurn(input);

  expect(bodyAt(0)["messages"]).toEqual([
    {
      role: "assistant",
      content: [
        {
          type: "tool_use",
          id: "call_1",
          name: "read_file",
          input: { path: "a.ts" },
        },
      ],
    },
    {
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: "call_1",
          content: "file contents",
        },
      ],
    },
    {
      role: "assistant",
      content: [{ type: "tool_use", id: "call_2", name: "run", input: {} }],
    },
    {
      role: "user",
      content: [
        { type: "tool_result", tool_use_id: "call_2", content: "ERROR: boom" },
      ],
    },
  ]);
  expect(bodyAt(0)["tools"]).toEqual([]);
});

test("decodes text deltas, tool blocks, and usage from the stream", async () => {
  stubFetch(() =>
    sse([
      {
        type: "message_start",
        message: { usage: { input_tokens: 11, output_tokens: 1 } },
      },
      {
        type: "content_block_delta",
        delta: { type: "text_delta", text: "Hel" },
      },
      {
        type: "content_block_delta",
        delta: { type: "text_delta", text: "lo" },
      },
      {
        type: "content_block_start",
        index: 0,
        content_block: { type: "tool_use", id: "toolu_1", name: "read_file" },
      },
      {
        type: "content_block_delta",
        index: 0,
        delta: { type: "input_json_delta", partial_json: '{"path":' },
      },
      {
        type: "content_block_delta",
        index: 0,
        delta: { type: "input_json_delta", partial_json: '"a.ts"}' },
      },
      {
        type: "content_block_start",
        index: 1,
        content_block: { type: "tool_use", id: "toolu_2", name: "broken" },
      },
      {
        type: "content_block_start",
        index: 2,
        content_block: { type: "tool_use", id: "toolu_3", name: "bad_json" },
      },
      {
        type: "content_block_delta",
        index: 2,
        delta: { type: "input_json_delta", partial_json: "{oops" },
      },
      { type: "message_delta", usage: { output_tokens: 7 } },
    ]),
  );
  const { input, deltas } = routed([{ role: "user", text: "hello" }]);

  const output = await anthropicAdapter.streamTurn(input);

  expect(output.text).toBe("Hello");
  expect(deltas).toEqual([
    { kind: "text", text: "Hel" },
    { kind: "text", text: "lo" },
  ]);
  expect(output.usage).toEqual({ inputTokens: 11, outputTokens: 7 });
  expect(output.continuation).toEqual([]);
  expect(output.calls[0]).toEqual({
    id: "toolu_1",
    name: "read_file",
    args: { path: "a.ts" },
  });
  expect(output.calls[1]).toEqual({
    id: "toolu_2",
    name: "broken",
    args: {},
  });
  const bad = output.calls[2];
  expect(bad?.id).toBe("toolu_3");
  expect(bad?.name).toBe("bad_json");
  if (bad === undefined || !("argsError" in bad)) {
    throw new Error("expected an argsError call");
  }
  expect(bad.argsError).toContain("arguments were not valid JSON");
});

test("clamps max_tokens between 1024 and 8192", async () => {
  stubFetch(() => sse([]));
  const history: HistoryItem[] = [{ role: "user", text: "hello" }];

  await anthropicAdapter.streamTurn(
    routed(history, { contextWindow: 2048 }).input,
  );
  await anthropicAdapter.streamTurn(
    routed(history, { contextWindow: 200_000 }).input,
  );
  await anthropicAdapter.streamTurn(
    routed(history, { contextWindow: 8_000 }).input,
  );

  expect(bodyAt(0)["max_tokens"]).toBe(1024);
  expect(bodyAt(1)["max_tokens"]).toBe(8192);
  expect(bodyAt(2)["max_tokens"]).toBe(2000);
});

test("maps the model catalog and refuses a malformed one", async () => {
  stubFetch(() =>
    Response.json({
      data: [
        {
          id: "claude-think-1",
          display_name: "Thinker",
          context_window: 5000,
        },
        { id: "claude-plain" },
        { display_name: "No Id" },
        "junk",
      ],
    }),
  );

  const models = await anthropicAdapter.fetchModels(provider, "claude-secret");

  expect(models).toEqual([
    {
      externalId: "claude-think-1",
      displayName: "Thinker",
      contextWindow: 5000,
      reasoningLevels: ["low", "medium", "high"],
      priority: 1,
      supportedInApi: true,
    },
    {
      externalId: "claude-plain",
      displayName: "claude-plain",
      contextWindow: 200_000,
      reasoningLevels: [],
      priority: 2,
      supportedInApi: true,
    },
  ]);
  expect(anthropicAdapter.protocol).toBe("anthropic-messages");

  stubFetch(() => Response.json({ unexpected: true }));
  const error = await anthropicAdapter
    .fetchModels(provider, "claude-secret")
    .catch((cause: unknown) => cause);
  expect(error).toBeInstanceOf(MorseError);
  if (!(error instanceof MorseError)) throw new Error("expected MorseError");
  expect(error.kind).toBe("provider");
  expect(error.message).toContain("Claude model catalog had no data array");

  stubFetch(
    () =>
      new Response(JSON.stringify({ error: { message: "bad key" } }), {
        status: 401,
      }),
  );
  const { input } = routed([{ role: "user", text: "hello" }]);
  const refused = await anthropicAdapter
    .streamTurn(input)
    .catch((cause: unknown) => cause);
  expect(refused).toBeInstanceOf(MorseError);
  if (!(refused instanceof MorseError)) {
    throw new Error("expected MorseError");
  }
  expect(refused.kind).toBe("auth");
  expect(refused.message).toContain("Claude rejected the API key");
});
