import { describe, expect, test } from "bun:test";
import {
  nextRelease,
  parseReleaseTag,
  releaseTag,
  releaseVersion,
  type ReleaseId,
} from "./release";

const id = (series: number, counter: number): ReleaseId => ({
  generation: 0,
  series,
  counter,
});

describe("release numbering", () => {
  test("version form is 0.series.counter", () => {
    expect(releaseVersion(id(1, 0))).toBe("0.1.0");
    expect(releaseTag(id(1, 2))).toBe("v0.1.2");
  });

  test("the first release is 0.1.0", () => {
    expect(releaseVersion(nextRelease(null, { bumpSeries: false }))).toBe(
      "0.1.0",
    );
  });

  test("every release increments the counter", () => {
    expect(releaseVersion(nextRelease(id(1, 0), { bumpSeries: false }))).toBe(
      "0.1.1",
    );
    expect(releaseVersion(nextRelease(id(1, 41), { bumpSeries: false }))).toBe(
      "0.1.42",
    );
  });

  test("a series bump increments the series and resets the counter", () => {
    expect(releaseVersion(nextRelease(id(1, 41), { bumpSeries: true }))).toBe(
      "0.2.0",
    );
  });

  test("tag parsing accepts the three part form only", () => {
    expect(parseReleaseTag("v0.1.2")).toEqual({ series: 1, counter: 2 });
    expect(parseReleaseTag("v0.1.0912.0")).toBeNull();
    expect(parseReleaseTag("v1.0.0")).toBeNull();
    expect(parseReleaseTag("release-1")).toBeNull();
  });
});
