import { describe, expect, test } from "bun:test";
import { driveTui } from "./test-harness/verify-tui";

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

  test("/connect login selects the account without a chat line", async () => {
    const driver = await driveTui();
    try {
      await driver.send("/connect login sk-chatgpt-test");
      await driver.send("\r");
      await driver.waitForConnectCall("loginChatGpt");
      await driver.waitForFrame("connect  - (0%)");
      await driver.waitForSession((session) => session.model === "connect");
      expect(driver.connectCalls()).toContain("loginChatGpt");
      expect(driver.session().model).toBe("connect");
      expect(driver.connectSelection().backend).toBe("connect");
      expect(driver.output()).not.toContain("ChatGPT account added");
    } finally {
      await driver.stop();
    }
  });

  test("/connect import selects the credential without a chat line", async () => {
    const driver = await driveTui();
    try {
      await driver.send(
        '/connect import {"kind":"connect-key-ref","providerId":"openrouter","keyId":"key_openrouter"}',
      );
      await driver.send("\r");
      await driver.waitForConnectCall("importCredentialRef");
      await driver.waitForFrame("connect  - (0%)");
      await driver.waitForSession((session) => session.model === "connect");
      expect(driver.connectCalls()).toContain("importCredentialRef");
      expect(driver.session().model).toBe("connect");
      expect(driver.connectSelection().backend).toBe("connect");
      expect(driver.output()).not.toContain("credential ref validated");
    } finally {
      await driver.stop();
    }
  });
});
