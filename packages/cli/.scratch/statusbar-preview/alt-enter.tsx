import { driveTui } from "../../src/tui/verify-tui";

for (const keys of ["\u001b\r", "\u001b\n", "\u001b[13;3u", "\r"]) {
  const driver = await driveTui();
  try {
    await driver.send("first");
    await driver.send(keys);
    await driver.send("second");
    const composer =
      driver
        .frame()
        .split("\n")
        .find((value) => value.startsWith("❯")) ?? "(no composer)";
    console.log(
      JSON.stringify(keys),
      "runs",
      JSON.stringify(driver.runs()),
      "composer",
      JSON.stringify(composer),
    );
  } finally {
    await driver.stop();
  }
}
