/** Small, renderer-neutral formatters. No DOM, no terminal, no React. */

import { glyphWidth } from "../theme/glyphs";

/** A duration a person reads at a glance. */
export function formatDuration(ms: number): string {
  const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  if (safe < 60_000) {
    const seconds = safe / 1000;
    return seconds < 10 ? `${seconds.toFixed(1)}s` : `${Math.round(seconds)}s`;
  }
  const seconds = Math.floor((safe % 60_000) / 1000);
  if (safe >= 3_600_000) {
    const hours = Math.floor(safe / 3_600_000);
    const minutes = Math.floor((safe % 3_600_000) / 60_000);
    return `${hours}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
  }
  const minutes = Math.floor(safe / 60_000);
  return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

/** Token counts stay short so a status line never wraps. */
export function formatTokens(count: number): string {
  if (count < 1000) return String(count);
  if (count < 1_000_000) return `${(count / 1000).toFixed(1)}k`;
  return `${(count / 1_000_000).toFixed(1)}M`;
}

/**
 * A token count right-aligned in a status column. A label wider than the
 * column keeps its full text instead of asking for a negative pad.
 */
export function formatTokenColumn(count: number, width: number): string {
  const label = formatTokens(count);
  const pad = Math.max(0, Math.floor(width) - label.length);
  return `${" ".repeat(pad)}${label}`;
}

/**
 * Token counts for the turn status row, grok `turn_status.rs`
 * `format_tokens_short`. Lowercase suffixes. Two decimals under 10K, one
 * under 100K, whole thousands under a million, then the same ladder in
 * millions with two decimals under 10M.
 */
export function formatTurnTokens(count: number): string {
  const n = Math.max(0, Math.floor(count));
  if (n < 1_000) return String(n);
  if (n < 10_000) return `${(n / 1_000).toFixed(2)}k`;
  if (n < 100_000) return `${(n / 1_000).toFixed(1)}k`;
  if (n < 1_000_000) return `${Math.floor(n / 1_000)}k`;
  if (n < 10_000_000) return `${(n / 1_000_000).toFixed(2)}m`;
  return `${(n / 1_000_000).toFixed(1)}m`;
}

/** The branch segment label. An empty branch reads as a detached head, grok `location.rs`. */
export function branchLabel(branch: string): string {
  return branch.trim() === "" ? "detached" : branch;
}

export function formatCount(
  count: number,
  singular: string,
  plural: string,
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Collapses whitespace and cuts at the cell width, marking the cut. */
export function truncate(text: string, width: number): string {
  return truncateToWidth(text.replace(/\s+/g, " ").trim(), width);
}

const GRAPHEME = /\p{M}+|\P{M}\p{M}*/gu;

/**
 * Cuts text to a cell width. Wide glyphs cost two cells and combining marks
 * stay with their base, so a status label cannot overflow its column.
 */
export function truncateToWidth(text: string, width: number): string {
  if (width <= 0) return "";
  const clusters = text.match(GRAPHEME) ?? [];
  const within = (limit: number): string => {
    let out = "";
    let used = 0;
    for (const cluster of clusters) {
      const cells = glyphWidth(cluster);
      if (used + cells > limit) break;
      out += cluster;
      used += cells;
    }
    return out;
  };
  if (within(width) === text) return text;
  if (width === 1) return "…";
  return `${within(width - 1)}…`;
}

/**
 * A path as a person reads it. The home directory becomes `~`, separators
 * become `/`, and an optional width cuts from the middle so the file name
 * survives.
 */
export function displayPath(
  path: string,
  home?: string,
  width?: number,
): string {
  let shown = path.replace(/\\/g, "/");
  if (home !== undefined && home.length > 0) {
    const normalizedHome = home.replace(/\\/g, "/").replace(/\/$/, "");
    if (shown === normalizedHome) shown = "~";
    else if (shown.startsWith(`${normalizedHome}/`))
      shown = `~${shown.slice(normalizedHome.length)}`;
  }
  if (width === undefined || shown.length <= width) return shown;
  if (width <= 3) return "…";
  const tail = Math.ceil((width - 1) / 2);
  const head = width - 1 - tail;
  return `${shown.slice(0, head)}…${shown.slice(shown.length - tail)}`;
}
