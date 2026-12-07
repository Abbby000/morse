import { expect, test } from "bun:test";
import type { ChangedFile } from "./changed-files";
import {
  accompanimentViolations,
  isProductionSource,
  packageOf,
} from "./check-test-accompaniment";

function changed(
  path: string,
  status: ChangedFile["status"] = "modified",
): ChangedFile {
  return { path, added: 1, deleted: 1, status };
}

test("packageOf resolves apps, packages, and adapters; null outside", () => {
  expect(packageOf("apps/cli/src/main.ts")).toBe("apps/cli");
  expect(packageOf("packages/core/src/agent/agent.ts")).toBe("packages/core");
  expect(packageOf("packages/adapters/codex/src/sse.ts")).toBe(
    "packages/adapters/codex",
  );
  expect(packageOf("scripts/check-size.ts")).toBeNull();
  expect(packageOf("docs/design.md")).toBeNull();
});

test("isProductionSource excludes tests, harness sketches, and declarations", () => {
  expect(isProductionSource("packages/core/src/agent/agent.ts")).toBe(true);
  expect(isProductionSource("packages/core/src/agent/agent.test.ts")).toBe(
    false,
  );
  expect(
    isProductionSource("apps/cli/src/tui/test-harness/verify-x.ts"),
  ).toBe(false);
  expect(isProductionSource("packages/core/src/types.d.ts")).toBe(false);
  expect(isProductionSource("scripts/check-size.ts")).toBe(false);
});

test("production change without a same-package test change fails", () => {
  const violations = accompanimentViolations([
    changed("packages/core/src/agent/agent.ts"),
  ]);
  expect(violations).toHaveLength(1);
  expect(violations[0]).toContain("packages/core");
});

test("a same-package test change satisfies the gate", () => {
  const violations = accompanimentViolations([
    changed("packages/core/src/agent/agent.ts"),
    changed("packages/core/src/agent/agent.test.ts"),
  ]);
  expect(violations).toEqual([]);
});

test("a test change in another package does not satisfy the gate", () => {
  const violations = accompanimentViolations([
    changed("packages/core/src/agent/agent.ts"),
    changed("apps/cli/src/main.test.ts"),
  ]);
  expect(violations).toHaveLength(1);
});

test("pure deletions and docs-only changes pass", () => {
  expect(
    accompanimentViolations([
      changed("packages/core/src/agent/dead.ts", "deleted"),
    ]),
  ).toEqual([]);
  expect(accompanimentViolations([changed("AGENTS.md")])).toEqual([]);
  // Unused-import removal modifies a file but adds no lines.
  const importRemoval: ChangedFile = {
    path: "packages/core/src/agent/agent.ts",
    added: 0,
    deleted: 3,
    status: "modified",
  };
  expect(accompanimentViolations([importRemoval])).toEqual([]);
});
