import type { Interface } from "node:readline/promises";
import { MorseError, type Agent, type AgentEvent } from "@morse/core";
import { session } from "./session";

export async function repl(
  agent: Agent,
  reader: Interface,
  recorder?: ((event: AgentEvent) => void) | null,
): Promise<void> {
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
      let line: string;
      try {
        line = (await reader.question("> ")).trim();
      } catch {
        return;
      }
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
              session.render(event);
              recorder(event);
            }
          : (event: AgentEvent) => session.render(event);
        await agent.run(line, { onEvent, signal: controller.signal });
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
  }
}
