import { describe, expect, test } from "bun:test";
import {
  collectManifestPaths,
  findMissingManifestPaths,
} from "./check-manifest-sync.ts";

describe("collectManifestPaths", () => {
  test("collects string paths from nested manifest values", () => {
    const manifest = {
      modules: [
        { path: "packages/core/src/agent/agent.ts" },
        { name: "ui", dir: "packages/ui" },
      ],
      note: "no path here",
    };
    expect(collectManifestPaths(manifest)).toEqual([
      "packages/core/src/agent/agent.ts",
      "packages/ui",
    ]);
  });

  test("collects plain string entries in arrays", () => {
    expect(
      collectManifestPaths({ paths: ["docs/canonical/decisions.tsv"] }),
    ).toEqual(["docs/canonical/decisions.tsv"]);
  });
});

describe("findMissingManifestPaths", () => {
  test("passes when every manifest path exists", () => {
    const exists = (path: string) => path === "packages/core";
    expect(findMissingManifestPaths(["packages/core"], exists)).toEqual([]);
  });

  test("fails on a manifest entry for a removed module", () => {
    const violations = findMissingManifestPaths(
      ["packages/core", "packages/gone"],
      (path) => path === "packages/core",
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("packages/gone");
  });
});
