/**
 * Timeline rail geometry. Pure layout math copied from the reference
 * timeline: two chevron rows plus a window of turn ticks, centered in the
 * available height, sliding to keep the active turn visible and pinning
 * to the tail at the bottom.
 */

export const RAIL_WIDTH = 2;
export const MIN_TERMINAL_WIDTH = 60;
export const MIN_TURNS = 2;

export type RailViewport = {
  /** Turn at the viewport top, highlighted as active. */
  readonly active?: number;
  /** The viewport is scrolled to the bottom, pinning the window to the tail. */
  readonly atBottom: boolean;
};

export type TimelineRail = {
  /** First tick row, relative to the rail area top. */
  readonly ticksY: number;
  /** Chevron rows relative to the rail area top. */
  readonly upY: number;
  readonly downY: number;
  /** Turn indices shown as ticks. */
  readonly start: number;
  readonly end: number;
  readonly active?: number;
};

/** Columns to reserve: only on wide terminals with at least two turns. */
export function railWidth(
  showTimeline: boolean,
  terminalWidth: number,
  turnCount: number,
): number {
  if (!showTimeline) return 0;
  if (terminalWidth < MIN_TERMINAL_WIDTH) return 0;
  if (turnCount < MIN_TURNS) return 0;
  return RAIL_WIDTH;
}

/**
 * Rail geometry for an area of `height` rows, or null when there are too
 * few turns or no room for the chevrons plus at least one tick.
 */
export function computeRail(
  height: number,
  turnCount: number,
  viewport: RailViewport,
): TimelineRail | null {
  if (turnCount < MIN_TURNS) return null;
  const maxTicks = height - 2;
  if (maxTicks <= 0) return null;

  let start: number;
  let end: number;
  if (turnCount <= maxTicks) {
    start = 0;
    end = turnCount;
  } else {
    const tailStart = turnCount - maxTicks;
    if (viewport.atBottom) {
      start =
        viewport.active === undefined
          ? tailStart
          : Math.min(viewport.active, tailStart);
    } else {
      const active = viewport.active ?? turnCount - 1;
      start = Math.min(
        Math.max(0, active - Math.floor(maxTicks / 2)),
        tailStart,
      );
    }
    end = start + maxTicks;
  }

  const totalRows = end - start + 2;
  const top = Math.floor((height - totalRows) / 2);
  const ticksY = top + 1;
  return {
    ticksY,
    upY: top,
    downY: ticksY + (end - start),
    start,
    end,
    active: viewport.active,
  };
}

/** Tick glyphs: heavy double rule for the active turn, light for the rest. */
export function tickText(active: boolean): string {
  return active ? "━━" : " ─";
}
