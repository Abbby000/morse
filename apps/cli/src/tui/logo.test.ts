import { describe, expect, test } from "bun:test";
import { COMPACT_LOGO, LOGO, logoRows, usesFullLogo } from "./logo";
import { driveTui } from "./test-harness/verify-tui";

describe("monolith logo", () => {
  test("the mark is two thick dashes on a long-stroke baseline", () => {
    expect(LOGO).toHaveLength(4);
    expect(LOGO[0]).toBe("▀▀▀   ▀▀▀");
    expect(LOGO[LOGO.length - 1]).toBe("██ ███ ██");
    expect(usesFullLogo(31, 32)).toBe(true);
    expect(usesFullLogo(31, 24)).toBe(true);
    expect(usesFullLogo(31, 10)).toBe(true);
    expect(usesFullLogo(10, 24)).toBe(false);
  });

  test("an ordinary 24-row pane renders the full mark", async () => {
    const driver = await driveTui({ columns: 80, rows: 24 });
    try {
      const screen = driver.screen();
      expect(screen).toContain(LOGO[0]);
      const baseline = LOGO[LOGO.length - 1] ?? "";
      expect(screen).toContain(baseline);
    } finally {
      await driver.stop();
    }
  });

  test("only a narrow pane falls back to the compact mark", async () => {
    const driver = await driveTui({ columns: 13, rows: 24 });
    try {
      const screen = driver.screen();
      expect(screen).toContain(COMPACT_LOGO);
      expect(screen).not.toContain(LOGO[0]);
    } finally {
      await driver.stop();
    }
  });

  test("an approval overlay fits below the full mark at 24 rows", async () => {
    const driver = await driveTui({ columns: 80, rows: 24 });
    try {
      const pending = driver.requestApproval({
        command: "bun test",
        cwd: "/repo",
      });
      await driver.waitForFrame(["permission required", "1-3 pick"]);
      const screen = driver.screen();
      expect(screen).toContain(LOGO[0]);
      expect(screen).toContain("stop this tool call");
      await driver.send("3");
      expect(await pending).toBe(false);
    } finally {
      await driver.stop();
    }
  });
});
