import { driveTui } from "../src/tui/verify-tui";

function show(label: string, frame: string): void {
  console.log(`\n===== ${label} =====`);
  const lines = frame.split("\n");
  for (const line of lines) console.log(`|${line}`);
  console.log(`===== end ${label} (${lines.length} lines) =====`);
}

const idle = await driveTui();
try {
  show("idle welcome", idle.frame());
  await idle.send("run the tests");
  show("typed prompt", idle.frame());
} finally {
  await idle.stop();
}

const running = await driveTui(
  {},
  {
    onRun: () => [
      { type: "run_start" },
      { type: "user_message", text: "run the tests" },
      { type: "reasoning_delta", text: "I should check the test suite first." },
      { type: "assistant_text_delta", text: "Running the suite now.\n\n" },
      {
        type: "tool_call",
        call: { id: "c1", name: "bash", args: { command: "bun test" } },
      },
      {
        type: "tool_result",
        call: { id: "c1", name: "bash", args: { command: "bun test" } },
        result: { ok: true, output: "42 pass" },
      },
      {
        type: "assistant_text_delta",
        text: "All 42 tests pass. The suite is green and nothing regressed.\n",
      },
      { type: "usage", usage: { inputTokens: 1200, outputTokens: 340 } },
      {
        type: "run_complete",
        stopReason: "end_turn",
        usage: { inputTokens: 1200, outputTokens: 340 },
        durationMs: 4200,
        model: "luna",
        contextPercent: 12,
      },
    ],
  },
);
try {
  await running.send("run the tests\r");
  show("after run", running.frame());
} finally {
  await running.stop();
}

const approval = await driveTui();
try {
  const pending = approval.requestApproval({
    command: "rm -rf build",
    cwd: "C:/demo",
  });
  show("approval", approval.frame());
  await approval.send("\r");
  console.log("approval resolved", await pending);
} finally {
  await approval.stop();
}
