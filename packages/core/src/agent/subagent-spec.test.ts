import { expect, test } from "bun:test";
import {
  SUBAGENT_DEPTH_CEILING,
  SUBAGENT_FAN_OUT_CAP,
  SUBAGENT_PRESET_NAMES,
  SUBAGENT_PRESETS,
  intersectBudgets,
  intersectToolGrants,
  validateSubagentSpec,
  type SubagentSpec,
} from "./subagent-spec";

function spec(overrides: Partial<SubagentSpec> = {}): SubagentSpec {
  return { purpose: "explore the workspace", ...overrides };
}

test("a requested tool outside the parent grant is denied with the parent as cause", () => {
  const result = intersectToolGrants(
    ["read", "search", "bash"],
    ["read", "search"],
    ["read", "bash"],
  );
  expect(result.tools).toEqual(["read"]);
  expect(
    result.grants.map((grant) => String(grant.capability.id)).join(","),
  ).toBe("tool.read");
  expect(result.denied).toHaveLength(1);
  expect(result.denied[0]?.tool).toBe("bash");
  expect(result.denied[0]?.cause).toBe("parent");
  expect(result.denied[0]?.unavailable).toBe("unavailable");
  expect(result.denied[0]?.error).toContain("parent");
});

test("a requested tool outside the ceiling is denied with the ceiling as cause", () => {
  const result = intersectToolGrants(["read"], ["read", "bash"], ["bash"]);
  expect(result.tools).toEqual([]);
  expect(result.denied[0]?.tool).toBe("bash");
  expect(result.denied[0]?.cause).toBe("ceiling");
});

test("effective tools keep requested order without duplicates", () => {
  const result = intersectToolGrants(
    ["read", "search"],
    ["read", "search"],
    ["search", "read", "search"],
  );
  expect(result.tools).toEqual(["search", "read"]);
  expect(result.denied).toEqual([]);
});

test("the scout preset is read-only", () => {
  const scout = SUBAGENT_PRESETS.scout;
  expect(scout.workspaceMode).toBe("read-only");
  expect(scout.tools).toEqual(["read", "search", "list"]);
  for (const mutating of ["write", "edit", "bash"]) {
    expect(scout.tools).not.toContain(mutating);
  }
});

test("the six preset names match the spec", () => {
  expect(SUBAGENT_PRESET_NAMES).toEqual([
    "scout",
    "builder",
    "reviewer",
    "researcher",
    "runner",
    "specialist",
  ]);
  expect(Object.keys(SUBAGENT_PRESETS)).toEqual([
    "scout",
    "builder",
    "reviewer",
    "researcher",
    "runner",
    "specialist",
  ]);
});

test("intersected budgets take the minimum of ceiling, parent, and requested", () => {
  const budgets = intersectBudgets(
    { turns: 10, tokens: 1000, costUsd: 2, wallClockMs: 60_000 },
    { turns: 5, tokens: 2000, costUsd: 1, wallClockMs: 30_000 },
    { turns: 8, tokens: 500, costUsd: 5, wallClockMs: 90_000 },
  );
  expect(budgets).toEqual({
    turns: 5,
    tokens: 500,
    costUsd: 1,
    wallClockMs: 30_000,
  });
});

test("a budget defined in only one layer passes through the intersection", () => {
  expect(intersectBudgets({}, {}, { turns: 3 })).toEqual({ turns: 3 });
});

test("a valid spec passes validation", () => {
  expect(
    validateSubagentSpec(
      spec({
        budgets: { turns: 4, tokens: 100, costUsd: 0.5, wallClockMs: 1000 },
        maxDepth: 0,
        fanOutCap: 2,
      }),
    ),
  ).toEqual([]);
});

test("validation rejects budgets below the minimums", () => {
  const errors = validateSubagentSpec(
    spec({
      budgets: { turns: 0, tokens: 2.5, costUsd: 0, wallClockMs: -1 },
    }),
  );
  const message = errors.join("; ");
  expect(message).toContain("budgets.turns");
  expect(message).toContain("positive integer");
  expect(message).toContain("budgets.tokens");
  expect(message).toContain("budgets.costUsd");
  expect(message).toContain("positive number");
  expect(message).toContain("budgets.wallClockMs");
});

test("validation rejects a maxDepth above the depth ceiling", () => {
  const errors = validateSubagentSpec(
    spec({ maxDepth: SUBAGENT_DEPTH_CEILING + 1 }),
  );
  expect(errors.join("; ")).toContain("maxDepth");
  expect(validateSubagentSpec(spec({ maxDepth: SUBAGENT_DEPTH_CEILING }))).toEqual(
    [],
  );
});

test("validation rejects a fanOutCap above the fan-out cap", () => {
  const errors = validateSubagentSpec(
    spec({ fanOutCap: SUBAGENT_FAN_OUT_CAP + 1 }),
  );
  expect(errors.join("; ")).toContain("fanOutCap");
  expect(validateSubagentSpec(spec({ fanOutCap: SUBAGENT_FAN_OUT_CAP }))).toEqual(
    [],
  );
});
