import { afterEach, expect, test } from "bun:test";
import { MorseError } from "@morse/core/errors";
import type { HistoryItem, ToolSchema, TurnRequest } from "@morse/core";
import type { DiscoveredModel } from "../domain";
import { geminiAdapter } from "./gemini";
import type { ProviderDefinition, RoutedTurnRequest } from "./types";

const provider = {
  id: "google",
  label: "Google Gemini",
  protocol: "gemini-generate-content",
  auth: "google-api-key",
  baseUrl: "https://example.test/v1beta",
  modelsPath: "/models",
  chatPath: "/models/{model}:streamGenerateContent?alt=sse",
  aliases: [],
  keyHelpUrl: "https://example.test/keys",
} as unknown as ProviderDefinition;

const model: DiscoveredModel = {
  externalId: "gemini-test",
  displayName: "Gemini Test",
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
  tools: readonly ToolSchema[] = [],
): { input: RoutedTurnRequest; deltas: Delta[] } {
  const deltas: Delta[] = [];
  return {
    deltas,
    input: {
      request: {
        history,
        model: { slug: "google/gemini-test" },
        effort: "low",
        summaries: false,
        tools,
        instructions: "be brief",
        cacheKey: "test",
        bearer: "google-secret",
        account: "connect:key_test" as TurnRequest["account"],
        signal: new AbortController().signal,
        onDelta: (delta) => {
          deltas.push(delta);
        },
      },
      provider,
      model,
      externalId: model.externalId,
      secret: "google-secret",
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

test("encodes text, system instructions, and tools into a contents body", async () => {
  stubFetch(() =>
    sse([{ candidates: [{ content: { parts: [{ text: "ok" }] } }] }]),
  );
  const { input } = routed(
    [
      { role: "user", text: "hello" },
      { role: "assistant", text: "hi there" },
      { role: "summary", text: "did things" },
      { role: "assistant", text: "" },
    ],
    [readTool],
  );

  await geminiAdapter.streamTurn(input);

  expect(seen[0]?.url).toBe(
    "https://example.test/v1beta/models/gemini-test:streamGenerateContent?alt=sse",
  );
  expect(seen[0]?.init.headers).toMatchObject({
    "x-goog-api-key": "google-secret",
  });
  expect(bodyAt(0)).toEqual({
    contents: [
      { role: "user", parts: [{ text: "hello" }] },
      { role: "model", parts: [{ text: "hi there" }] },
      {
        role: "user",
        parts: [
          {
            text: "Summary of the earlier work in this session:\ndid things",
          },
        ],
      },
      { role: "model", parts: [] },
    ],
    systemInstruction: { parts: [{ text: "be brief" }] },
    tools: [
      {
        functionDeclarations: [
          {
            name: "read_file",
            description: "Read a file",
            parameters: {
              type: "object",
              properties: { path: { type: "string" } },
              required: ["path"],
            },
          },
        ],
      },
    ],
    generationConfig: { temperature: 0.2 },
  });
});

test("encodes tool rounds as functionCall and functionResponse parts", async () => {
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

  await geminiAdapter.streamTurn(input);

  expect(bodyAt(0)["contents"]).toEqual([
    {
      role: "model",
      parts: [{ functionCall: { name: "read_file", args: { path: "a.ts" } } }],
    },
    {
      role: "user",
      parts: [
        {
          functionResponse: {
            name: "read_file",
            response: { output: "file contents" },
          },
        },
      ],
    },
    {
      role: "model",
      parts: [{ functionCall: { name: "run", args: {} } }],
    },
    {
      role: "user",
      parts: [
        {
          functionResponse: {
            name: "run",
            response: { output: "ERROR: boom" },
          },
        },
      ],
    },
  ]);
  expect(bodyAt(0)["tools"]).toEqual([]);
});

test("falls back to the instructions as the only content when history is empty", async () => {
  stubFetch(() => sse([]));
  const { input } = routed([]);

  await geminiAdapter.streamTurn(input);

  expect(bodyAt(0)).toEqual({
    contents: [{ role: "user", parts: [{ text: "be brief" }] }],
    systemInstruction: { parts: [{ text: "be brief" }] },
    tools: [],
    generationConfig: { temperature: 0.2 },
  });
});

test("decodes text parts, function calls, and usage from the stream", async () => {
  stubFetch(() =>
    sse([
      {
        candidates: [{ content: { parts: [{ text: "Hel" }, { text: "lo" }] } }],
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 6 },
      },
      {
        candidates: [
          {
            content: {
              parts: [
                { functionCall: { name: "read_file", args: { path: "a.ts" } } },
              ],
            },
          },
        ],
      },
      {
        candidates: [
          {
            content: {
              parts: [{ functionCall: { name: "no_args", args: "nope" } }],
            },
          },
        ],
      },
      { note: "no candidates here" },
    ]),
  );
  const { input, deltas } = routed([{ role: "user", text: "hello" }]);

  const output = await geminiAdapter.streamTurn(input);

  expect(output.text).toBe("Hello");
  expect(deltas).toEqual([
    { kind: "text", text: "Hel" },
    { kind: "text", text: "lo" },
  ]);
  expect(output.usage).toEqual({ inputTokens: 5, outputTokens: 6 });
  expect(output.continuation).toEqual([]);
  expect(output.calls).toEqual([
    { id: "call_0", name: "read_file", args: { path: "a.ts" } },
    { id: "call_1", name: "no_args", args: {} },
  ]);
});

test("maps the model catalog, filtering to generateContent models", async () => {
  stubFetch(() =>
    Response.json({
      models: [
        {
          name: "models/gemini-x",
          displayName: "Gemini X",
          inputTokenLimit: 12_000,
          supportedGenerationMethods: ["generateContent"],
        },
        {
          name: "models/embed-only",
          displayName: "Embed Only",
          supportedGenerationMethods: ["embedContent"],
        },
        {
          name: "plain",
          supportedGenerationMethods: ["generateContent"],
        },
        { supportedGenerationMethods: ["generateContent"] },
        "junk",
      ],
    }),
  );

  const models = await geminiAdapter.fetchModels(provider, "google-secret");

  expect(models).toEqual([
    {
      externalId: "gemini-x",
      displayName: "Gemini X",
      contextWindow: 12_000,
      reasoningLevels: [],
      priority: 1,
      supportedInApi: true,
    },
    {
      externalId: "plain",
      displayName: "plain",
      contextWindow: 128_000,
      reasoningLevels: [],
      priority: 2,
      supportedInApi: true,
    },
  ]);
  expect(geminiAdapter.protocol).toBe("gemini-generate-content");
});

test("refuses a malformed catalog and a rejected key", async () => {
  stubFetch(() => Response.json({ unexpected: true }));

  const error = await geminiAdapter
    .fetchModels(provider, "google-secret")
    .catch((cause: unknown) => cause);

  expect(error).toBeInstanceOf(MorseError);
  if (!(error instanceof MorseError)) throw new Error("expected MorseError");
  expect(error.kind).toBe("provider");
  expect(error.message).toContain(
    "Google Gemini model catalog had no models array",
  );

  stubFetch(
    () =>
      new Response(JSON.stringify({ error: { message: "bad key" } }), {
        status: 401,
      }),
  );
  const { input } = routed([{ role: "user", text: "hello" }]);
  const refused = await geminiAdapter
    .streamTurn(input)
    .catch((cause: unknown) => cause);
  expect(refused).toBeInstanceOf(MorseError);
  if (!(refused instanceof MorseError)) {
    throw new Error("expected MorseError");
  }
  expect(refused.kind).toBe("auth");
  expect(refused.message).toContain("Google Gemini rejected the API key");
});
