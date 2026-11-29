import { driveTui } from "../../src/tui/verify-tui";

const driver = await driveTui();
try {
  await driver.waitForFrame("C:/demo");
  console.log(driver.frame());
} finally {
  await driver.stop();
}
