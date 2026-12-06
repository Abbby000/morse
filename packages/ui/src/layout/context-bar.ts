/**
 * Context usage labels and colors, copied from grok-build
 * `crates/codegen/xai-grok-pager/src/views/context_bar.rs`.
 *
 * Pure functions only. A component passes tokens and a theme and draws the
 * returned label with the returned color. No component decides how a token
 * count is spelled or where usage turns from quiet to warning.
 */

import { progressBarText } from "./progress-bar";
import type { Theme } from "../theme/theme";

/**
 * A token count as a compact string of at most four characters.
 * `0-999` stays whole, `1K-9.9K` keeps one decimal, `10K-999K` drops it,
 * and the same ladder repeats for `M`. Negative input reads as zero.
 */
export function fmtContextTokens(n: number): string {
  const count = Math.max(0, Math.floor(n));
  if (count < 1_000) return String(count);
  if (count < 10_000) return `${(count / 1_000).toFixed(1)}K`;
  if (count < 1_000_000) return `${Math.floor(count / 1_000)}K`;
  if (count < 10_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  return `${Math.floor(count / 1_000_000)}M`;
}

/**
 * A percentage as a fixed five character field. Below ten keeps two
 * decimals, ten and up keeps one, and a full context reads `MAX %`.
 */
export function fmtPct5(pct: number): string {
  if (pct >= 100) return "MAX %";
  if (pct < 10) return `${pct.toFixed(2)}%`;
  return `${pct.toFixed(1)}%`;
}

/** Usage as a percentage of the window. A missing window reports zero. */
export function usagePercentage(used: number, total: number): number {
  if (total <= 0) return 0;
  return (Math.max(0, used) / total) * 100;
}

export type ColorBreakpoint = {
  readonly pct: number;
  readonly hex: string;
};

/**
 * The grok default breakpoints. `text_primary` at rest, the user accent
 * through the middle, warning from three quarters, and error near full.
 * Our roles map one to one: text, accent, warning, danger.
 */
export function defaultContextBreakpoints(theme: Theme): ColorBreakpoint[] {
  return [
    { pct: 0, hex: theme.color.text.hex },
    { pct: 50, hex: theme.color.accent.hex },
    { pct: 65, hex: theme.color.accent.hex },
    { pct: 75, hex: theme.color.warning.hex },
    { pct: 85, hex: theme.color.warning.hex },
    { pct: 95, hex: theme.color.danger.hex },
  ];
}

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace(/^#/, "");
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  return [r, g, b];
}

function rgbToHex(r: number, g: number, b: number): string {
  const part = (v: number): string =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`;
}

function lerpHex(a: string, b: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(
    ar + (br - ar) * clamped,
    ag + (bg - ag) * clamped,
    ab + (bb - ab) * clamped,
  );
}

/** Blends between breakpoints for a given percentage, as grok `blend_color`. */
export function blendContextColor(
  pct: number,
  breakpoints: readonly ColorBreakpoint[],
): string {
  const first = breakpoints[0];
  if (first === undefined) return "#000000";
  if (pct <= first.pct) return first.hex;
  for (let i = 0; i + 1 < breakpoints.length; i += 1) {
    const prev = breakpoints[i] ?? first;
    const next = breakpoints[i + 1] ?? prev;
    if (pct <= next.pct) {
      const span = next.pct - prev.pct;
      const t = span === 0 ? 0 : (pct - prev.pct) / span;
      return lerpHex(prev.hex, next.hex, t);
    }
  }
  return breakpoints[breakpoints.length - 1]?.hex ?? first.hex;
}

/** The urgency color for a usage percentage against a theme. */
export function contextBarColor(pct: number, theme: Theme): string {
  return blendContextColor(pct, defaultContextBreakpoints(theme));
}

const PCT_WIDTH = 5;
const BAR_PCT_GAP = 1;
const MIN_WIDTH = BAR_PCT_GAP + PCT_WIDTH;

/**
 * The default status label, `used / total`, right padded to the minimum
 * hover width so swapping in the hover bar never shifts the layout.
 * Returns null when there is no window to measure against.
 */
export function contextBarLabel(used: number, total: number): string | null {
  if (total <= 0) return null;
  const label = `${fmtContextTokens(used)} / ${fmtContextTokens(total)}`;
  if (label.length >= MIN_WIDTH) return label;
  return `${label}${" ".repeat(MIN_WIDTH - label.length)}`;
}

/**
 * The hover form: progress bar, one space, then the five character
 * percentage. Same total width as the default label, so hovering never
 * shifts the status row. Returns null without a window.
 */
export function contextBarHoverText(
  used: number,
  total: number,
): string | null {
  if (total <= 0) return null;
  const width = contextBarWidth(used, total);
  const pct = usagePercentage(used, total);
  const bar = progressBarText(width - MIN_WIDTH, pct / 100);
  return `${bar} ${fmtPct5(pct)}`;
}

/** The cell width both label forms occupy, hover included. */
export function contextBarWidth(used: number, total: number): number {
  if (total <= 0) return MIN_WIDTH;
  const label = `${fmtContextTokens(used)} / ${fmtContextTokens(total)}`;
  return Math.max(label.length, MIN_WIDTH);
}
