import { describe, expect, test } from "bun:test";
import { driveTui } from "./verify-tui";

describe("TUI shell", () => {
  test("/connect export shows a reference without secrets", async () => {
    const driver = await driveTui();
    try {
      await driver.send("/connect export key_openrouter");
      await driver.send("\r");
      const deadline = Date.now() + 1500;
      while (
        Date.now() < deadline &&
        !driver.output().includes("credential ref")
      ) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      const out = driver.output();
      expect(out).toContain("credential ref");
      expect(out).toContain("connect-key-ref");
      expect(out).not.toContain("openrouter-key");
    } finally {
      await driver.stop();
    }
  });

  test("/connect login adds a ChatGPT account without a CLI key", async () => {
    const driver = await driveTui();
    try {
      await driver.send("/connect login sk-chatgpt-test");
      await driver.send("\r");
      const deadline = Date.now() + 1500;
      while (
        Date.now() < deadline &&
        !driver.output().includes("ChatGPT account added")
      ) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(driver.output()).toContain("ChatGPT account added");
    } finally {
      await driver.stop();
    }
  });

  test("/connect import validates the reference without crashing", async () => {
    const driver = await driveTui();
    try {
      await driver.send(
        '/connect import {"kind":"connect-key-ref","providerId":"openrouter","keyId":"key_openrouter"}',
      );
      await driver.send("\r");
      const deadline = Date.now() + 1500;
      while (
        Date.now() < deadline &&
        !driver.output().includes("credential ref validated")
      ) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(driver.output()).toContain("credential ref validated");
    } finally {
      await driver.stop();
    }
  });
});
