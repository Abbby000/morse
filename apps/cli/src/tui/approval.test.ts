import { expect, test } from "bun:test";
import { createApprovalCoordinator } from "./approval";

function coordinatorWithIds(ids: readonly string[]) {
  const allowedPatterns = new Set<string>();
  let index = 0;
  const coordinator = createApprovalCoordinator({
    allowedPatterns,
    makeId: () => ids[index++] ?? `id-${index}`,
  });
  return { allowedPatterns, coordinator };
}

test("an allowed pattern skips later prompts and is shared with the caller", async () => {
  const { allowedPatterns, coordinator } = coordinatorWithIds(["a", "b"]);
  const first = coordinator.request(
    { command: "bun test src", cwd: "/repo" },
    () => undefined,
  );
  coordinator.resolve("a", true, true);

  expect(await first).toBe(true);
  expect(allowedPatterns.has("bun test")).toBe(true);
  expect(
    await coordinator.request(
      { command: "bun test packages", cwd: "/repo" },
      () => {
        throw new Error("should not prompt again");
      },
    ),
  ).toBe(true);
});

test("pending approvals resolve independently", async () => {
  const { coordinator } = coordinatorWithIds(["a", "b"]);
  const prompts: string[] = [];
  const first = coordinator.request(
    { command: "rm -rf one", cwd: "/repo" },
    (prompt) => prompts.push(prompt.id),
  );
  const second = coordinator.request(
    { command: "rm -rf two", cwd: "/repo" },
    (prompt) => prompts.push(prompt.id),
  );

  expect(prompts).toEqual(["a", "b"]);
  coordinator.resolve("b", false, false);
  coordinator.resolve("a", true, false);
  expect(await first).toBe(true);
  expect(await second).toBe(false);
});

test("dispose denies every pending approval", async () => {
  const { coordinator } = coordinatorWithIds(["a", "b"]);
  const first = coordinator.request(
    { command: "rm -rf one", cwd: "/repo" },
    () => undefined,
  );
  const second = coordinator.request(
    { command: "rm -rf two", cwd: "/repo" },
    () => undefined,
  );

  coordinator.dispose();
  expect(await first).toBe(false);
  expect(await second).toBe(false);
});
