import { PassThrough } from "node:stream";
import { describe, expect, test } from "bun:test";
import { withoutSynchronizedOutput } from "./terminal";

async function runWrite(values: readonly string[]): Promise<string> {
  const target = new PassThrough();
  const chunks: string[] = [];
  target.on("data", (chunk: Buffer | string) => chunks.push(chunk.toString()));

  const stdout = withoutSynchronizedOutput(target);
  for (const value of values) stdout.write(value);
  target.end();
  await new Promise<void>((resolve) => target.on("end", resolve));

  return chunks.join("");
}

describe("withoutSynchronizedOutput", () => {
  test("removes begin and end sync markers", async () => {
    expect(await runWrite(["\u001b[?2026h", "frame", "\u001b[?2026l"])).toBe(
      "frame",
    );
  });

  test("keeps alt screen and cursor sequences intact", async () => {
    expect(await runWrite(["\u001b[?1049h\u001b[?25l", "frame"])).toBe(
      "\u001b[?1049h\u001b[?25lframe",
    );
  });

  test("a marker split across writes never leaks into the frame", async () => {
    expect(await runWrite(["\u001b[?2026", "hframe\u001b[?2026", "l"])).toBe(
      "frame",
    );
    expect(await runWrite(["\u001b[?1049", "h\u001b[?25lframe"])).toBe(
      "\u001b[?1049h\u001b[?25lframe",
    );
  });
});
