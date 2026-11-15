import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { MorseError, type Agent, type AgentEvent } from "@morse/core";
import { render } from "./render";

export async function repl(
  agent: Agent,
  recorder?: ((event: AgentEvent) => void) | null,
): Promise<void> {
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
        const onEvent = recorder
          ? (event: AgentEvent) => {
              render(event);
              recorder(event);
            }
          : render;
        await agent.run(line, { onEvent, signal: controller.signal });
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
