/** Small, renderer-neutral formatters. No DOM, no terminal, no React. */

/** A duration a person reads at a glance. */
export function formatDuration(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe < 60_000) {
    const seconds = safe / 1000;
    return seconds < 10 ? `${seconds.toFixed(1)}s` : `${Math.round(seconds)}s`;
  }
  const minutes = Math.floor(safe / 60_000);
  const seconds = Math.floor((safe % 60_000) / 1000);
  return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

/** Token counts stay short so a status line never wraps. */
export function formatTokens(count: number): string {
  if (count < 1000) return String(count);
  if (count < 1_000_000) return `${(count / 1000).toFixed(1)}k`;
  return `${(count / 1_000_000).toFixed(1)}M`;
}

export function formatCount(
  count: number,
  singular: string,
  plural: string,
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Collapses whitespace and cuts at the width, marking the cut. */
export function truncate(text: string, width: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (width <= 0) return "";
  if (flat.length <= width) return flat;
  if (width === 1) return "…";
  return `${flat.slice(0, width - 1)}…`;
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
