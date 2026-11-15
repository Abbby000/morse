import type { AgentEvent } from "@morse/core";

const DIM = "\x1b[2m";
const RED = "\x1b[31m";
const RESET = "\x1b[0m";

export function render(event: AgentEvent): void {
  switch (event.type) {
    case "reasoning_delta":
      process.stderr.write(`${DIM}${event.text}${RESET}`);
      break;
    case "assistant_text_delta":
      process.stdout.write(event.text);
      break;
    case "tool_call":
      process.stderr.write(
        `\n-> ${event.call.name} ${event.call.argsPreview}\n`,
      );
      break;
    case "tool_result":
      process.stderr.write(
        event.result.ok
          ? `${DIM}  ok${RESET}\n`
          : `${RED}  ${event.result.error}${RESET}\n`,
      );
      break;
    case "usage":
      break;
    case "compaction":
      process.stderr.write(
        `${DIM}[context trimmed: ${event.removed} items]${RESET}\n`,
      );
      break;
    default: {
      const exhaustive: never = event;
      throw new Error(`unhandled event: ${JSON.stringify(exhaustive)}`);
    }
  }
}
