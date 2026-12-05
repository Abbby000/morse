/**
 * Credit bar and usage warning text. Pure builders copied from the reference
 * credit bar rules: the bar reads `Credits used: N%` colored by band, and
 * warnings appear near the limit with a critical flag above 95 percent.
 */

export type CreditBand = "success" | "warning" | "danger";

/** Bar color band: error at full, warning from 80, success below. */
export function creditBarBand(pct: number): CreditBand {
  if (pct >= 100) return "danger";
  if (pct >= 80) return "warning";
  return "success";
}

/** The bar string. Fractional percentages round for display. */
export function creditBarText(pct: number): string {
  return `Credits used: ${Math.round(Math.max(0, pct))}%`;
}

export type UsagePeriod = "weekly" | "monthly" | "other";

export type UsageWarningInput = {
  /** Effective usage percent, 0 to 100 or more. */
  readonly pct: number;
  readonly period?: UsagePeriod;
  /** Prepaid credits left in dollars, when at full usage. */
  readonly creditsLeftDollars?: number;
  /** Pay-as-you-go cap left in dollars, when at full usage. */
  readonly payAsYouGoLeftDollars?: number;
};

export type UsageWarning = {
  readonly text: string;
  readonly critical: boolean;
};

function formatDollars(n: number): string {
  const value = Math.max(0, n);
  return Number.isInteger(value) ? `$${value}` : `$${value.toFixed(2)}`;
}

function periodLabel(period: UsagePeriod | undefined): string {
  if (period === "weekly") return "Weekly limit";
  if (period === "monthly") return "Monthly limit";
  return "Usage";
}

/**
 * The prompt usage warning, or null when usage is at or under 90 percent
 * effective use. At full usage, prepaid credits and pay-as-you-go caps take
 * over the text. Remaining percent is the complement of floored usage.
 */
export function usageWarning(input: UsageWarningInput): UsageWarning | null {
  const pct = input.pct;
  if (pct >= 100 && input.creditsLeftDollars !== undefined) {
    return {
      text: `Credits left: ${formatDollars(input.creditsLeftDollars)}`,
      critical: true,
    };
  }
  if (pct >= 100 && input.payAsYouGoLeftDollars !== undefined) {
    const left = input.payAsYouGoLeftDollars;
    if (left > 10) return null;
    return {
      text: `Pay-as-you-go limit left: ${formatDollars(left)}`,
      critical: left <= 5,
    };
  }
  if (pct <= 90) return null;
  const remaining = 100 - Math.floor(pct);
  return {
    text: `${periodLabel(input.period)} left: ${remaining}%`,
    critical: pct > 95,
  };
}
