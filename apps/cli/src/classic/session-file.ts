import type { AgentEvent } from "@morse/core";

export class SessionFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SessionFileError";
  }
}

export type RecordedEvent = {
  readonly event: AgentEvent;
  readonly line: number;
};

export function fail(source: string, line: number, detail: string): never {
  throw new SessionFileError(`${source}:${line}: ${detail}`);
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>; // typed-ok: value passed the object guard above
}

/** Parses one JSON event per line. Both replay and resume use this reader. */
export function parseEventLines(
  text: string,
  source: string,
): readonly RecordedEvent[] {
  const events: RecordedEvent[] = [];
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index] ?? "";
    if (raw.trim() === "") continue;
    const line = index + 1;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      fail(
        source,
        line,
        `invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    const event = asRecord(parsed);
    if (event === null) fail(source, line, "not a JSON object");
    if (typeof event["type"] !== "string") {
      fail(source, line, "missing an event type");
    }
    events.push({ event: event as unknown as AgentEvent, line }); // typed-ok: the reader checks the event type before this cast
  }
  return events;
}
