/**
 * NDJSON framing for SessionEvent values on the local socket.
 * One event per line, newline terminated. Decoding is the boundary:
 * each complete line is parsed and checked with validateEvent from
 * schema.ts before it becomes a typed SessionEvent. Encoding trusts
 * the typed value it is given.
 */
import { validateEvent } from "./schema";
import type { SessionEvent } from "./session";

/** Serialize one event as a single newline-terminated NDJSON frame. */
export function encodeEventFrame(event: SessionEvent): string {
  return `${JSON.stringify(event)}\n`;
}

export type EventFrameDecoder = {
  push(chunk: string): SessionEvent[];
};

function parseFrame(line: string): SessionEvent {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    throw new Error("invalid event frame: not JSON");
  }
  const result = validateEvent(parsed);
  if (!result.ok) {
    throw new Error(`invalid event frame: ${result.message}`);
  }
  return parsed as SessionEvent; // typed-ok: validateEvent checked parsed against the SessionEvent schema above
}

/**
 * Create a streaming decoder. Chunks may split a frame at any point.
 * Only newline-terminated frames are delivered, in order.
 */
export function createEventFrameDecoder(): EventFrameDecoder {
  let buffer = "";
  return {
    push(chunk: string): SessionEvent[] {
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      const events: SessionEvent[] = [];
      for (const line of lines) {
        if (line.trim() === "") continue;
        events.push(parseFrame(line));
      }
      return events;
    },
  };
}

/** Events with seq greater than lastSeq, in input order. The boundary seq is excluded. */
export function replayAfter(
  events: readonly SessionEvent[],
  lastSeq: number,
): SessionEvent[] {
  return events.filter((event) => event.seq > lastSeq);
}

export type ReplayCursor = {
  readonly lastSeq: number;
  apply(events: readonly SessionEvent[]): SessionEvent[];
};

/**
 * Stateful replay filter. apply returns only events past the cursor
 * and advances the cursor past them, so feeding the same batch again
 * delivers nothing twice.
 */
export function createReplayCursor(lastSeq = 0): ReplayCursor {
  let cursor = lastSeq;
  return {
    get lastSeq() {
      return cursor;
    },
    apply(events: readonly SessionEvent[]): SessionEvent[] {
      const fresh = replayAfter(events, cursor);
      for (const event of fresh) {
        if (event.seq > cursor) cursor = event.seq;
      }
      return fresh;
    },
  };
}
