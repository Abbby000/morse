const { driveTui } = await import("../src/tui/verify-tui");

const MODELS = [
  {
    ref: "openai/gpt-5",
    providerId: "openai",
    displayName: "GPT-5",
    contextWindow: 272000,
    reasoningLevels: ["low", "medium", "high"],
    active: false,
  },
] as const;

for (const keys of [
  ["/theme", "\u001b[B", "\r"],
  ["/models", "\r"],
  ["/variants", "\r", "\u001b[B", "\r"],
  ["/help", "\r"],
  ["/status", "\r"],
]) {
  const driver = await driveTui({ models: MODELS });
  try {
    for (const key of keys) await driver.send(key);
    await new Promise((resolve) => setTimeout(resolve, 100));
    console.log(
      `${JSON.stringify(keys)} => ${JSON.stringify(driver.output())}`,
    );
  } finally {
    await driver.stop();
  }
}
