/**
 * The shared theme as CSS custom properties, for CSS renderers.
 *
 * A terminal maps a role to an xterm index, a browser to a CSS variable, and a
 * phone to its own design system. All three read the same role tokens from
 * `theme.ts`, so every interface of the project draws one consistent
 * palette. This module exports the palette as `--morse-<role>` custom
 * properties with the theme's hex value; a CSS renderer assigns these to its
 * own `<html>` or a root element.
 */
import type { Theme } from "./theme";

/** The prefix every exported variable carries, so the namespace is one word. */
export const CSS_PREFIX = "--morse-";

/** Every role of a theme as a CSS custom property, keyed by role name. */
export function cssVariables(theme: Theme): Record<string, string> {
  const variables: Record<string, string> = {};
  for (const [role, color] of Object.entries(theme.color)) {
    variables[`${CSS_PREFIX}${role}`] = color.hex;
  }
  return variables;
}
