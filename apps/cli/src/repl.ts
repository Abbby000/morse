import type { Interface } from "node:readline/promises";
import { MorseError, type Agent, type AgentEvent } from "@morse/core";
import { readRecording } from "./resume";
import { session, style } from "./session";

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
    process.stdout.write(`${style.dim(`morse · ${process.cwd()}`)}\n`);
    process.stdout.write(
      `${style.dim("Type a message to begin · /help for commands · /exit to quit")}\n`,
    );
    for (;;) {
      let line: string;
      try {
        line = (
          await reader.question(`${style.accent("morse")} ${style.bold("›")} `)
        ).trim();
      } catch {
        return;
      }
      if (line === "/exit") return;
      if (line === "/help") {
        process.stdout.write(
          `${style.dim(
            "  /reset          clear conversation\n  /resume <file>  continue a recorded session\n  /help           show this help\n  /exit           quit\n",
          )}\n`,
        );
        continue;
      }
      if (line === "/resume" || line.startsWith("/resume ")) {
        const argument = unquote(line.slice("/resume".length).trim());
        if (argument === "") {
          process.stdout.write(
            `${style.dim("  usage: /resume <file.jsonl>")}\n`,
          );
          continue;
        }
        try {
          const recording = await readRecording(argument);
          agent.resume(recording.items);
          const notes: string[] = [];
          if (recording.droppedCalls > 0) {
            notes.push(
              `${recording.droppedCalls} unfinished tool call dropped`,
            );
          }
          if (recording.unknownTypes.length > 0) {
            notes.push(`ignored ${recording.unknownTypes.join(", ")}`);
          }
          const suffix = notes.length > 0 ? ` · ${notes.join(" · ")}` : "";
          process.stdout.write(
            `${style.dim(
              `  resumed ${recording.items.length} items from ${argument}${suffix}`,
            )}\n`,
          );
        } catch (error) {
          process.stderr.write(
            `${error instanceof Error ? error.message : String(error)}\n`,
          );
        }
        continue;
      }
      if (line === "/reset") {
        agent.reset();
        process.stdout.write(`${style.dim("  conversation reset")}\n`);
        continue;
      }
      if (line === "") continue;
      if (line.startsWith("/")) {
        process.stdout.write(
          `${style.dim(`  unknown command ${line.split(/\s+/)[0]}. /help for commands`)}\n`,
        );
        continue;
      }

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

/** A path with spaces can be quoted, so the quotes come off again. */
function unquote(value: string): string {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1);
  }
  return value;
}
