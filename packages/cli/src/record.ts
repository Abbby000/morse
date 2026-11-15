import { createWriteStream } from "node:fs";
import { readFile } from "node:fs/promises";
import type { AgentEvent } from "@morse/core";
import { render } from "./render";

export function createRecorder(
  path: string,
  append: boolean,
): (event: AgentEvent) => void {
  const stream = createWriteStream(path, { flags: append ? "a" : "w" });
  return (event: AgentEvent) => {
    stream.write(`${JSON.stringify(event)}\n`);
  };
}

export async function replayFile(
  path: string,
  sink: (event: AgentEvent) => void = render,
): Promise<number> {
  const text = await readFile(path, "utf8");
  let count = 0;
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    sink(JSON.parse(line) as AgentEvent);
    count += 1;
  }
  return count;
}
