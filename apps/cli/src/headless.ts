import type { AgentEvent, Usage, VerificationStatus } from "@morse/core";

export type OutputFormat = "plain" | "json";

export type HeadlessSink = {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
};

export type HeadlessEmitter = {
  handle: (event: AgentEvent) => void;
  finish: (stopReason: string, verification?: VerificationStatus) => void;
  fail: (message: string) => void;
};

export function createHeadlessEmitter(
  format: OutputFormat,
  sink: HeadlessSink,
): HeadlessEmitter {
  let text = "";
  let turns = 0;
  let usage: Usage | undefined;

  const handle = (event: AgentEvent): void => {
    switch (event.type) {
      case "assistant_text_delta":
        if (format === "plain") sink.stdout(event.text);
        else text += event.text;
        break;
      case "assistant_reset":
        text = "";
        break;
      case "tool_call":
        if (format === "plain") sink.stderr(`  ${event.call.name}\n`);
        break;
      case "tool_result":
        if (format === "plain" && !event.result.ok) {
          sink.stderr(`  ${event.call.name} failed: ${event.result.error}\n`);
        }
        break;
      case "checkpoint_failed":
        if (format === "plain") {
          sink.stderr(`  checkpoint failed: ${event.error}\n`);
        }
        break;
      case "usage":
        turns += 1;
        break;
      case "run_complete":
        usage = event.usage;
        break;
      case "compaction":
      case "reasoning_delta":
      case "run_start":
      case "user_message":
        break;
    }
  };

  const finish = (
    stopReason: string,
    verification?: VerificationStatus,
  ): void => {
    if (format === "plain") {
      if (verification !== undefined) {
        sink.stderr(`verification: ${verification}\n`);
      }
      sink.stdout("\n");
      return;
    }
    const result: Record<string, unknown> = {
      text,
      stopReason,
      numTurns: turns,
    };
    if (usage !== undefined) result["usage"] = usage;
    if (verification !== undefined) result["verification"] = verification;
    sink.stdout(`${JSON.stringify(result, null, 2)}\n`);
  };

  const fail = (message: string): void => {
    if (format === "json") {
      sink.stdout(`${JSON.stringify({ type: "error", message })}\n`);
    } else {
      sink.stderr(`error: ${message}\n`);
    }
  };

  return { handle, finish, fail };
}
