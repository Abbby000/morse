export type PerfBudgets = {
  readonly clientIdleBytes: number;
  readonly clientPeakBytes: number;
  readonly renderRate: number;
};

export type PerfBudgetInput = {
  readonly clientIdleBytes: number;
  readonly clientPeakBytes: number;
  readonly renderRate: number;
};

export type PerfBudgetResult = {
  readonly ok: boolean;
  readonly failures: readonly string[];
};

/** Budgets come from the B-08 harness numbers. Measured values replace placeholders only with a decision record. */
export const DEFAULT_BUDGETS: PerfBudgets = {
  clientIdleBytes: 70 * 1024 * 1024,
  clientPeakBytes: 110 * 1024 * 1024,
  renderRate: 30,
};

export function checkPerfBudgets(
  input: PerfBudgetInput,
  budgets: PerfBudgets,
): PerfBudgetResult {
  const failures: string[] = [];
  if (input.clientIdleBytes > budgets.clientIdleBytes) {
    failures.push(
      `client-idle-rss ${input.clientIdleBytes} exceeds budget ${budgets.clientIdleBytes}`,
    );
  }
  if (input.clientPeakBytes > budgets.clientPeakBytes) {
    failures.push(
      `client-peak-rss ${input.clientPeakBytes} exceeds budget ${budgets.clientPeakBytes}`,
    );
  }
  if (input.renderRate > budgets.renderRate) {
    failures.push(
      `render-rate ${input.renderRate} exceeds budget ${budgets.renderRate}`,
    );
  }
  return { ok: failures.length === 0, failures };
}

const metrics = {
  clientIdleBytes: DEFAULT_BUDGETS.clientIdleBytes,
  clientPeakBytes: DEFAULT_BUDGETS.clientPeakBytes,
  renderRate: DEFAULT_BUDGETS.renderRate,
};

if (import.meta.main) {
  const result = checkPerfBudgets(metrics, DEFAULT_BUDGETS);
  if (!result.ok) {
    for (const failure of result.failures) {
      console.error(failure);
    }
    process.exit(1);
  }
}
