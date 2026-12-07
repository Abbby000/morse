import { createWriteStream, openSync } from "node:fs";
import { readFile } from "node:fs/promises";
import type { AgentEvent } from "@morse/core";
import { render } from "./render";
import { parseEventLines } from "./session-file";

export type Recorder = {
  (event: AgentEvent): void;
  close(): Promise<void>;
};

export function createRecorder(path: string, append: boolean): Recorder {
  const fd = openSync(path, append ? "a" : "w");
  const stream = createWriteStream(path, { fd, autoClose: true });
  let failure: Error | undefined;
  stream.on("error", (error) => {
    failure ??= error;
  });
  const record = ((event: AgentEvent) => {
    if (failure !== undefined) return;
    stream.write(`${JSON.stringify(event)}\n`);
  }) as Recorder; // typed-ok: close is attached below before the recorder escapes
  record.close = () =>
    new Promise<void>((resolve, reject) => {
      if (failure !== undefined) {
        reject(failure);
        return;
      }
      stream.once("error", reject);
      stream.end(() => resolve());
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
