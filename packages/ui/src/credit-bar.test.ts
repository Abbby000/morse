import { describe, expect, test } from "bun:test";
import { creditBarBand, creditBarText, usageWarning } from "./credit-bar";

describe("credit bar", () => {
  test("bands switch at 80 and 100", () => {
    expect(creditBarBand(0)).toBe("success");
    expect(creditBarBand(79.9)).toBe("success");
    expect(creditBarBand(80)).toBe("warning");
    expect(creditBarBand(99.9)).toBe("warning");
    expect(creditBarBand(100)).toBe("danger");
  });

  test("the bar text rounds the percent", () => {
    expect(creditBarText(42.4)).toBe("Credits used: 42%");
    expect(creditBarText(42.6)).toBe("Credits used: 43%");
  });
});

describe("usage warning", () => {
  test("quiet at or under 90 percent", () => {
    expect(usageWarning({ pct: 90 })).toBeNull();
    expect(usageWarning({ pct: 12 })).toBeNull();
  });

  test("remaining is the complement of floored usage", () => {
    expect(usageWarning({ pct: 91.7 })).toEqual({
      text: "Usage left: 9%",
      critical: false,
    });
    expect(usageWarning({ pct: 96, period: "weekly" })).toEqual({
      text: "Weekly limit left: 4%",
      critical: true,
    });
    expect(usageWarning({ pct: 95, period: "monthly" })?.critical).toBe(false);
  });

  test("credits take over at full usage and stay critical", () => {
    expect(usageWarning({ pct: 100, creditsLeftDollars: 5 })).toEqual({
      text: "Credits left: $5",
      critical: true,
    });
    expect(usageWarning({ pct: 100, creditsLeftDollars: 5.5 })?.text).toBe(
      "Credits left: $5.50",
    );
  });

  test("pay-as-you-go warns at ten dollars or under, critical at five", () => {
    expect(usageWarning({ pct: 100, payAsYouGoLeftDollars: 11 })).toBeNull();
    expect(usageWarning({ pct: 100, payAsYouGoLeftDollars: 10 })).toEqual({
      text: "Pay-as-you-go limit left: $10",
      critical: false,
    });
    expect(usageWarning({ pct: 100, payAsYouGoLeftDollars: 5 })?.critical).toBe(
      true,
    );
  });
});
