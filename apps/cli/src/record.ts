import { createWriteStream } from "node:fs";
import { readFile } from "node:fs/promises";
import type { AgentEvent } from "@morse/core";
import { render } from "./render";
import { parseEventLines } from "./session-file";

export type Recorder = {
  (event: AgentEvent): void;
  close(): Promise<void>;
};

export function createRecorder(path: string, append: boolean): Recorder {
  const stream = createWriteStream(path, { flags: append ? "a" : "w" });
  const record = ((event: AgentEvent) => {
    stream.write(`${JSON.stringify(event)}\n`);
  }) as Recorder;
  record.close = () =>
    new Promise<void>((resolve, reject) => {
      stream.once("error", reject);
      stream.end(resolve);
    });
  return record;
}

export async function replayFile(
  path: string,
  sink: (event: AgentEvent) => void = render,
): Promise<number> {
  const text = await readFile(path, "utf8");
  const events = parseEventLines(text, path);
  for (const recorded of events) sink(recorded.event);
  return events.length;
}
