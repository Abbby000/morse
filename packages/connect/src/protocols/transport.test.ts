import { expect, test } from "bun:test";
import { MorseError } from "@morse/core/errors";
import { failure } from "./transport";
import type { ProviderDefinition } from "./types";

const provider = {
  id: "opencode",
  label: "OpenCode",
  protocol: "openai-chat",
  auth: "bearer",
  baseUrl: "https://example.test/v1",
  modelsPath: "/models",
  chatPath: "/chat/completions",
  aliases: [],
  keyHelpUrl: "https://example.test/keys",
} as unknown as ProviderDefinition;

test("a provider error message reaches the user", async () => {
  const error = await failure(
    provider,
    new Response(
      JSON.stringify({
        type: "error",
        error: {
          type: "FreeUsageLimitError",
          message: "Free usage limit reached. Subscribe to continue",
        },
      }),
      { status: 429 },
    ),
  );
  expect(error).toBeInstanceOf(MorseError);
  expect(error.message).toContain("OpenCode request failed (429)");
  expect(error.message).toContain("Free usage limit reached");
  expect(error.message).not.toContain("FreeUsageLimitError");
});

test("a bare provider error body is still shown", async () => {
  const error = await failure(
    provider,
    new Response("quota gone", { status: 429 }),
  );
  expect(error.message).toContain("quota gone");
});

test("an invalid key stays an auth error", async () => {
  const error = await failure(
    provider,
    new Response(JSON.stringify({ error: { message: "API_KEY_INVALID" } }), {
      status: 400,
    }),
  );
  expect(error.kind).toBe("auth");
});
