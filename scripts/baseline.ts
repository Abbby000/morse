/**
 * Baseline ratchet shared by the static gates.
 *
 * A baseline file maps `file|rule` keys to violation counts recorded on
 * repo history. A gate compares the current counts against the baseline:
 * any key whose count grew, or that is new, fails the gate. Counts may
 * only shrink; run a checker's `--write` mode to record the smaller
 * numbers. The baseline file itself is reviewed like code, so raising a
 * count is a visible, deliberate diff.
 */

export type Baseline = Readonly<Record<string, number>>;

export type BaselineComparison = {
  /** Keys that grew or appeared, formatted for display. */
  readonly violations: readonly string[];
  /** Keys whose recorded count is now higher than the current count. */
  readonly shrunk: readonly string[];
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function countKeys(keys: Iterable<string>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const key of keys) counts[key] = (counts[key] ?? 0) + 1;
  return counts;
}

export function compareBaseline(
  baseline: Baseline,
  current: Baseline,
): BaselineComparison {
  const violations: string[] = [];
  for (const key of Object.keys(current).sort()) {
    const now = current[key] ?? 0;
    const allowed = baseline[key] ?? 0;
    if (now > allowed) {
      violations.push(
        allowed === 0
          ? `${key}: ${now} new (baseline 0)`
          : `${key}: ${now} (baseline ${allowed})`,
      );
    }
  }
  const shrunk: string[] = [];
  for (const key of Object.keys(baseline).sort()) {
    const recorded = baseline[key] ?? 0;
    const now = current[key] ?? 0;
    if (now < recorded) {
      shrunk.push(`${key}: baseline ${recorded}, now ${now}`);
    }
  }
  return { violations, shrunk };
}

export function readBaseline(text: string, source: string): Baseline {
  const parsed: unknown = JSON.parse(text);
  if (!isRecord(parsed)) {
    throw new Error(`${source} must be a JSON object of key -> count`);
  }
  const baseline: Record<string, number> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
      throw new Error(`${source}: count for "${key}" must be a
non-negative integer`);
    }
    baseline[key] = value;
  }
  return baseline;
}

export function serializeBaseline(counts: Baseline): string {
  const sorted: Record<string, number> = {};
  for (const key of Object.keys(counts).sort()) {
    sorted[key] = counts[key] ?? 0;
  }
  return `${JSON.stringify(sorted, null, 2)}\n`;
}
