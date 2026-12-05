import { MorseError } from "@morse/core/errors";
import type { ProviderDefinition } from "./types";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function stringOf(
  value: Record<string, unknown>,
  key: string,
): string | undefined {
  const found = value[key];
  return typeof found === "string" ? found : undefined;
}

export function numberOr(
  value: Record<string, unknown>,
  key: string,
  fallback: number,
): number {
  const found = value[key];
  return typeof found === "number" && Number.isFinite(found) ? found : fallback;
}

export function authHeaders(
  provider: ProviderDefinition,
  secret: string,
): Record<string, string> {
  if (provider.auth === "google-api-key") {
    return { "x-goog-api-key": secret };
  }
  if (provider.auth === "x-api-key") {
    return {
      "x-api-key": secret,
      "anthropic-version": "2023-06-01",
    };
  }
  return { Authorization: `Bearer ${secret}` };
}

export function modelsUrl(provider: ProviderDefinition): string {
  return `${provider.baseUrl.replace(/\/$/, "")}${provider.modelsPath}`;
}

export function chatUrl(
  provider: ProviderDefinition,
  externalId: string,
): string {
  const path = provider.chatPath.replace(
    "{model}",
    encodeURIComponent(externalId),
  );
  return `${provider.baseUrl.replace(/\/$/, "")}${path}`;
}

function messageOf(body: string): string {
  try {
    const parsed: unknown = JSON.parse(body);
    if (!isRecord(parsed)) return "";
    const error = parsed["error"];
    const message = isRecord(error)
      ? (stringOf(error, "message") ?? stringOf(parsed, "message"))
      : (stringOf(parsed, "message") ??
        (typeof error === "string" ? error : undefined));
    return message ?? "";
  } catch {
    return "";
  }
}

export async function failure(
  provider: ProviderDefinition,
  response: Response,
): Promise<MorseError> {
  const body = await response.text().catch(() => "");
  if (response.status === 401 || body.includes("API_KEY_INVALID")) {
    return new MorseError("auth", `${provider.label} rejected the API key`);
  }
  const detail = messageOf(body) || body.trim();
  return new MorseError(
    "provider",
    `${provider.label} request failed (${response.status})${detail ? `: ${detail.slice(0, 300)}` : ""}`,
  );
}

export async function fetchJson(
  provider: ProviderDefinition,
  url: string,
  secret: string,
  signal: AbortSignal | undefined,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...authHeaders(provider, secret),
      },
      signal,
    });
  } catch (cause) {
    if (signal?.aborted) {
      throw new MorseError("cancelled", `${provider.label} request aborted`);
    }
    throw new MorseError(
      "network",
      `could not reach ${provider.label}: ${String(cause)}`,
    );
  }
  if (!response.ok) {
    throw await failure(provider, response);
  }
  try {
    return (await response.json()) as unknown;
  } catch (cause) {
    throw new MorseError(
      "provider",
      `${provider.label} returned malformed JSON: ${String(cause)}`,
    );
  }
}

export async function fetchStream(
  provider: ProviderDefinition,
  url: string,
  secret: string,
  signal: AbortSignal,
  body: string,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "text/event-stream",
        ...authHeaders(provider, secret),
      },
      body,
      signal,
    }).catch((cause: unknown) => {
      if (signal.aborted) {
        throw new MorseError("cancelled", `${provider.label} request aborted`);
      }
      throw new MorseError(
        "network",
        `could not reach ${provider.label}: ${String(cause)}`,
      );
    });
  } catch (cause) {
    throw cause;
  }
  if (!response.ok) {
    throw await failure(provider, response);
  }
  if (!response.body) {
    throw new MorseError("provider", `${provider.label} returned no stream`);
  }
  return response;
}

export async function* parseSse(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of body) {
    buffer = `${buffer}${decoder.decode(chunk, { stream: true })}`.replaceAll(
      "\r\n",
      "\n",
    );
    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      const raw = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      const data = dataOf(raw);
      if (data !== null) yield data;
      boundary = buffer.indexOf("\n\n");
    }
  }
  const tail = dataOf(buffer);
  if (tail !== null) yield tail;
}

function dataOf(raw: string): string | null {
  const lines: string[] = [];
  for (const line of raw.split("\n")) {
    if (line === "" || line.startsWith(":")) continue;
    if (!line.startsWith("data:")) continue;
    const value = line.slice(5);
    lines.push(value.startsWith(" ") ? value.slice(1) : value);
  }
  return lines.length === 0 ? null : lines.join("\n");
}

export function linkSignal(
  signal: AbortSignal,
  stallMs: number,
): {
  readonly signal: AbortSignal;
  readonly reset: () => void;
  readonly clear: () => void;
  readonly stalled: () => boolean;
} {
  const controller = new AbortController();
  let stalled = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  if (signal.aborted) controller.abort(signal.reason);
  const onAbort = (): void => controller.abort(signal.reason);
  signal.addEventListener("abort", onAbort, { once: true });
  const clear = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    signal.removeEventListener("abort", onAbort);
  };
  const reset = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      stalled = true;
      controller.abort();
    }, stallMs);
  };
  return {
    signal: controller.signal,
    reset,
    clear,
    stalled: () => stalled,
  };
}

export function parseToolArguments(raw: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(raw);
  if (!isRecord(parsed)) {
    throw new Error("tool arguments were not a JSON object");
  }
  return parsed;
}

export function toolCallFrom(
  id: string,
  name: string,
  rawArguments: string,
):
  | { id: string; name: string; args: Record<string, unknown> }
  | {
      id: string;
      name: string;
      argsError: string;
    } {
  try {
    return { id, name, args: parseToolArguments(rawArguments) };
  } catch (cause) {
    return {
      id,
      name,
      argsError: `arguments were not valid JSON: ${String(cause)}`,
    };
  }
}
