import { Text, useAnimation } from "ink";
import type { ReactNode } from "react";
import { GLYPH, SPINNER_FRAMES, toneColor, type Tone } from "@morse/ui";
import { useTheme } from "../theme";

/**
 * The plus-like spinner. One shared timer in Ink drives every animation, so a
 * single spinner costs one throttled render instead of a timer per frame.
 */
export function Spinner({
  active,
  tone = "accent",
}: {
  active: boolean;
  tone?: Tone;
}): ReactNode {
  const { frame } = useAnimation({ interval: 80, isActive: active });
  const theme = useTheme();
  const glyph = active
    ? (SPINNER_FRAMES[frame % SPINNER_FRAMES.length] ?? GLYPH.active)
    : GLYPH.idle;
  return <Text color={toneColor(tone, theme).hex}>{glyph}</Text>;
}
