import { timingSafeEqual } from "node:crypto";
import type { AgentEvent } from "@morse/core";
import type { EventSubscriber, SessionEntry } from "./types";

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function authorized(request: Request, apiToken: string): boolean {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match !== null && safeEqual(match[1]!, apiToken);
}

export function sessionResponse(entry: SessionEntry): Response {
  return Response.json({
    id: entry.id,
    cwd: entry.cwd,
    model: entry.model,
    effort: entry.effort,
  });
}

export function runStream(
  entry: SessionEntry,
  prompt: string,
  signal: AbortSignal,
): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const enqueue = (event: AgentEvent): void => {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
        );
        for (const subscriber of entry.subscribers) subscriber.send(event);
      };
      const abort = new AbortController();
      entry.runs.add(abort);
      const onAbort = (): void => abort.abort();
      if (signal.aborted) abort.abort();
      else signal.addEventListener("abort", onAbort);
      try {
        await entry.agent.run(prompt, {
          signal: abort.signal,
          onEvent: enqueue,
        });
        controller.close();
      } catch (error) {
        controller.error(error);
      } finally {
        signal.removeEventListener("abort", onAbort);
        entry.runs.delete(abort);
      }
    },
  });
  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache",
      "x-accel-buffering": "no",
    },
  });
}

export function eventStream(
  entry: SessionEntry,
  signal: AbortSignal,
): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(": connected\n\n"));
      let closed = false;
      const close = (): void => {
        if (closed) return;
        closed = true;
        entry.subscribers.delete(subscriber);
        signal.removeEventListener("abort", close);
        try {
          controller.close();
        } catch {
          return;
        }
      };
      const subscriber: EventSubscriber = {
        send: (event) => {
          if (closed) return;
          try {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
            );
          } catch {
            close();
          }
        },
        close,
      };
      entry.subscribers.add(subscriber);
      if (signal.aborted) close();
      else signal.addEventListener("abort", close, { once: true });
    },
  });
  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache",
      "x-accel-buffering": "no",
    },
  });
}
