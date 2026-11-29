export type RenderSummary = {
  readonly frames: number;
  readonly averageMs: number;
  readonly maxMs: number;
};

export function summarizeRenderTimes(
  samples: readonly number[],
): RenderSummary {
  if (samples.length === 0) {
    return { frames: 0, averageMs: 0, maxMs: 0 };
  }
  let total = 0;
  let max = 0;
  for (const sample of samples) {
    total += sample;
    if (sample > max) max = sample;
  }
  return {
    frames: samples.length,
    averageMs: total / samples.length,
    maxMs: max,
  };
}

export function formatRenderSummary(summary: RenderSummary): string {
  return `render ${summary.frames} frames · avg ${summary.averageMs.toFixed(2)}ms · max ${summary.maxMs.toFixed(2)}ms\n`;
}
