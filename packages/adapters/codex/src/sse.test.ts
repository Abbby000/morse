import { expect, test } from "bun:test";
import { normalizeSseText, parseSse, type SseFrame } from "./sse";

function streamOf(chunks: readonly string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

async function framesOf(chunks: readonly string[]): Promise<SseFrame[]> {
  const frames: SseFrame[] = [];
  for await (const frame of parseSse(streamOf(chunks))) frames.push(frame);
  return frames;
}

function parsed(frame: SseFrame): unknown {
  return JSON.parse(frame.data) as unknown;
}

test("normalizes lone carriage returns as frame separators", async () => {
  expect(normalizeSseText("a\rb\r\nc")).toBe("a\nb\nc");
  const frames = await framesOf([
    'data: {"type":"token"}\r\rdata: {"type":"done"}\r\r',
  ]);
  expect(frames.map((frame) => parsed(frame))).toEqual([
    { type: "token" },
    { type: "done" },
  ]);
});

test("yields text and reasoning deltas as typed frames", async () => {
  const frames = await framesOf([
    'data: {"type":"response.output_text.delta","delta":"hello"}\n\n',
    'data: {"type":"response.reasoning_summary_text.delta","delta":"thinking"}\n\n',
  ]);
  expect(frames.length).toBe(2);
  expect(parsed(frames[0]!)).toEqual({
    type: "response.output_text.delta",
    delta: "hello",
  });
  expect(parsed(frames[1]!)).toEqual({
    type: "response.reasoning_summary_text.delta",
    delta: "thinking",
  });
  // Frames carry the payload so provider.ts can fold the deltas by type.
  expect(frames[0]!.event).toBe("message");
});

test("carries the usage payload on the response.completed frame", async () => {
  const frames = await framesOf([
    'data: {"type":"response.completed","response":{"usage":{"input_tokens":3,"output_tokens":7}}}\n\n',
  ]);
  expect(frames.length).toBe(1);
  const event = parsed(frames[0]!) as {
    type: string;
    response: { usage: { input_tokens: number; output_tokens: number } };
  };
  expect(event.type).toBe("response.completed");
  expect(event.response.usage.input_tokens).toBe(3);
  expect(event.response.usage.output_tokens).toBe(7);
});

test("joins multiple data lines in one frame with a newline", async () => {
  const frames = await framesOf(["data: line one\ndata: line two\n\n"]);
  expect(frames.length).toBe(1);
  expect(frames[0]!.data).toBe("line one\nline two");
});

test("ignores comment lines and frames with no data", async () => {
  const frames = await framesOf([": keep-alive\n\n", "event: ping\n\n"]);
  expect(frames.length).toBe(0);
});

test("normalizes CRLF line endings", async () => {
  const frames = await framesOf(['data: {"delta":"crlf"}\r\n\r\n']);
  expect(frames.length).toBe(1);
  expect(parsed(frames[0]!)).toEqual({ delta: "crlf" });
});

test("yields a trailing frame without a blank line", async () => {
  const frames = await framesOf(['data: {"delta":"tail"}']);
  expect(frames.length).toBe(1);
  expect(parsed(frames[0]!)).toEqual({ delta: "tail" });
});

test("parses a frame split across chunks", async () => {
  const frames = await framesOf([
    'data: {"type":"response.output_text.delta","delta":"sp',
    'lit"}\n\ndata: {"delta":"end"}\n\n',
  ]);
  expect(frames.length).toBe(2);
  expect((parsed(frames[0]!) as { delta: string }).delta).toBe("split");
  expect((parsed(frames[1]!) as { delta: string }).delta).toBe("end");
});
