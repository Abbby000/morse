import { expect, test } from "bun:test";
import type { ChangedFile } from "./changed-files";
import { assessDiff, diffTotal } from "./check-diff-size";

function changed(
  path: string,
  added: number,
  deleted: number,
): ChangedFile {
  return { path, added, deleted, status: "modified" };
}

test("diffTotal excludes generated files by default", () => {
  const files = [
    changed("packages/core/src/agent/agent.ts", 10, 5),
    changed("bun.lock", 500, 500),
    changed("docs/generated/generated-status.md", 100, 100),
  ];
  expect(diffTotal(files)).toBe(15);
  expect(diffTotal(files, true)).toBe(1215);
});

test("assessDiff passes at the limit and fails above it", () => {
  const at = assessDiff([changed("a.ts", 400, 200)], 600);
  expect(at.ok).toBe(true);
  expect(at.total).toBe(600);
  const over = assessDiff([changed("a.ts", 400, 201)], 600);
  expect(over.ok).toBe(false);
  expect(over.largest[0]?.path).toBe("a.ts");
});

test("assessDiff ranks largest files first", () => {
  const assessment = assessDiff(
    [changed("small.ts", 1, 1), changed("big.ts", 90, 10)],
    600,
  );
  expect(assessment.largest.map((file) => file.path)).toEqual([
    "big.ts",
    "small.ts",
  ]);
});
