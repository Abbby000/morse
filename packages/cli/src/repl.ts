import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { MorseError, type Agent } from "@morse/core";
import { render } from "./render";

export async function repl(agent: Agent): Promise<void> {
  const reader = createInterface({ input: stdin, output: stdout });
  let controller: AbortController | null = null;
  let lastInterrupt = 0;

  const onInterrupt = () => {
    const now = Date.now();
    if (controller && now - lastInterrupt < 1000) {
      process.exit(130);
    }
    lastInterrupt = now;
    controller?.abort();
  };
  process.on("SIGINT", onInterrupt);

  try {
    for (;;) {
      const line = (await reader.question("> ")).trim();
      if (line === "/exit") return;
      if (line === "/reset") {
        agent.reset();
        continue;
      }
      if (line === "") continue;

      controller = new AbortController();
      try {
        await agent.run(line, { onEvent: render, signal: controller.signal });
        process.stdout.write("\n");
      } catch (error) {
        if (error instanceof MorseError && error.kind === "cancelled") continue;
        process.stderr.write(
          `${error instanceof Error ? error.message : String(error)}\n`,
        );
      } finally {
        controller = null;
      }
    }
  } finally {
    process.off("SIGINT", onInterrupt);
    reader.close();
  }
}
