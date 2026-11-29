import { driveTui } from "../../src/tui/verify-tui";
const driver = await driveTui();
try {
  await driver.send("first");
  await driver.send("\u001b\r");
  await driver.send("second");
  const lines = driver
    .frame()
    .split("\n")
    .filter((l) => l.includes("first") || l.includes("second"));
  console.log(JSON.stringify(lines));
} finally {
  await driver.stop();
}
