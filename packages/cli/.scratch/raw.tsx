import { driveTui } from "../src/tui/verify-tui";

const driver = await driveTui(
  {},
  {
    onRun: () => [
      { type: "run_start" },
      { type: "user_message", text: "run the tests" },
      { type: "assistant_text_delta", text: "Running the suite now.\n" },
      {
        type: "tool_call",
        call: { id: "c1", name: "bash", args: { command: "bun test" } },
      },
      {
        type: "tool_result",
        call: { id: "c1", name: "bash", args: { command: "bun test" } },
        result: { ok: true, output: "42 pass" },
      },
      { type: "assistant_text_delta", text: "All 42 tests pass.\n" },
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
  await driver.send("run the tests\r");
  console.log(JSON.stringify(driver.output()));
} finally {
  await driver.stop();
}
