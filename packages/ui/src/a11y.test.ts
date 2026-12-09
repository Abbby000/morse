import { describe, expect, test } from "bun:test";
import {
  isReducedMotion,
  labelAttributes,
  labelledByAttributes,
  liveRegionAttributes,
  progressbarAttributes,
  REDUCED_MOTION_MEDIA_QUERY,
  REDUCED_MOTION_TOKEN,
  spinnerFrameAt,
  streamingLiveRegionAttributes,
} from "./a11y";

describe("live region attributes", () => {
  test("the default region is a polite atomic status", () => {
    expect(liveRegionAttributes()).toEqual({
      role: "status",
      "aria-live": "polite",
      "aria-atomic": "true",
    });
  });

  test("an assertive region takes the alert role", () => {
    expect(liveRegionAttributes({ politeness: "assertive" })).toEqual({
      role: "alert",
      "aria-live": "assertive",
      "aria-atomic": "true",
    });
  });

  test("a streaming region is polite and non-atomic", () => {
    expect(streamingLiveRegionAttributes()).toEqual({
      role: "status",
      "aria-live": "polite",
      "aria-atomic": "false",
    });
    expect(
      liveRegionAttributes({ politeness: "polite", atomic: false }),
    ).toEqual({
      role: "status",
      "aria-live": "polite",
      "aria-atomic": "false",
    });
  });
});

describe("label attributes", () => {
  test("a label trims into an aria-label attribute", () => {
    expect(labelAttributes("  Search sessions  ")).toEqual({
      "aria-label": "Search sessions",
    });
  });

  test("a blank label adds no attribute", () => {
    expect(labelAttributes("   ")).toEqual({});
    expect(labelAttributes("")).toEqual({});
  });

  test("an id trims into an aria-labelledby attribute", () => {
    expect(labelledByAttributes("  panel-title  ")).toEqual({
      "aria-labelledby": "panel-title",
    });
    expect(labelledByAttributes("  ")).toEqual({});
  });
});

describe("progressbar attributes", () => {
  test("a labelled value carries label and range attributes", () => {
    expect(
      progressbarAttributes({ label: "Loading", value: 25, max: 100 }),
    ).toEqual({
      role: "progressbar",
      "aria-label": "Loading",
      "aria-valuemin": 0,
      "aria-valuemax": 100,
      "aria-valuenow": 25,
    });
  });

  test("the value clamps into the range", () => {
    expect(
      progressbarAttributes({ label: "Loading", value: 120, max: 100 })[
        "aria-valuenow"
      ],
    ).toBe(100);
    expect(
      progressbarAttributes({ label: "Loading", value: -5, max: 100 })[
        "aria-valuenow"
      ],
    ).toBe(0);
  });

  test("blank label and value text drop their attributes", () => {
    expect(
      progressbarAttributes({
        label: "  ",
        value: 1,
        max: 2,
        valueText: "  ",
      }),
    ).toEqual({
      role: "progressbar",
      "aria-valuemin": 0,
      "aria-valuemax": 2,
      "aria-valuenow": 1,
    });
  });

  test("value text carries into aria-valuetext", () => {
    expect(
      progressbarAttributes({
        label: "Download",
        value: 1,
        max: 4,
        valueText: "1 of 4",
      })["aria-valuetext"],
    ).toBe("1 of 4");
  });
});

describe("reduced motion", () => {
  test("the token and media query name the reduce preference", () => {
    expect(REDUCED_MOTION_TOKEN).toBe("reduce");
    expect(REDUCED_MOTION_MEDIA_QUERY).toBe("(prefers-reduced-motion: reduce)");
    expect(isReducedMotion("reduce")).toBe(true);
    expect(isReducedMotion("no-preference")).toBe(false);
  });

  test("reduced motion holds the first spinner frame still", () => {
    for (const index of [0, 1, 3, 99, -2]) {
      expect(spinnerFrameAt(index, "reduce")).toBe("*");
    }
  });

  test("full motion cycles the spinner frames and wraps", () => {
    expect(spinnerFrameAt(0, "no-preference")).toBe("*");
    expect(spinnerFrameAt(1, "no-preference")).toBe("◊");
    expect(spinnerFrameAt(5, "no-preference")).toBe("*");
    expect(spinnerFrameAt(-1, "no-preference")).toBe("╲");
  });
});
