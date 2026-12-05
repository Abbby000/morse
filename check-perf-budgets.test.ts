import { expect, test } from "bun:test";
import {
  checkPerfBudgets,
  DEFAULT_BUDGETS,
  type PerfBudgetInput,
  type PerfBudgets,
} from "./check-perf-budgets";

const budgets: PerfBudgets = DEFAULT_BUDGETS;

test("a fixture above 110 MB peak fails the budget check", () => {
  const result = checkPerfBudgets(
    {
      clientIdleBytes: 70 * 1024 * 1024,
      clientPeakBytes: 120 * 1024 * 1024,
      renderRate: 30,
    },
    budgets,
  );
  expect(result.ok).toBe(false);
});

test("a fixture within budget passes", () => {
  const result = checkPerfBudgets(
    {
      clientIdleBytes: 70 * 1024 * 1024,
      clientPeakBytes: 100 * 1024 * 1024,
      renderRate: 30,
    },
    budgets,
  );
  expect(result.ok).toBe(true);
});
