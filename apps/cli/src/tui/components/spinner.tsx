import { Text, useAnimation } from "ink";
import type { ReactNode } from "react";
import { GLYPH, SPINNER_FRAMES } from "@morse/ui/glyphs";
import { toneColor, type Tone } from "@morse/ui/tones";
import { useTheme } from "../theme";

/** The glyph a frame draws. An idle spinner never reads the frame. */
export function spinnerGlyph(active: boolean, frame: number): string {
  return active
    ? (SPINNER_FRAMES[frame % SPINNER_FRAMES.length] ?? GLYPH.active)
    : GLYPH.idle;
}

/**
 * The plus-like spinner. One shared timer in Ink drives every active spinner,
 * so a single spinner costs one throttled render instead of a timer per frame.
 * An idle spinner does not subscribe to that timer at all.
 */
export function Spinner({
  active,
  tone = "accent",
}: {
  active: boolean;
  tone?: Tone;
}): ReactNode {
  return active ? <ActiveSpinner tone={tone} /> : <IdleSpinner tone={tone} />;
}

function ActiveSpinner({ tone }: { tone: Tone }): ReactNode {
  const { frame } = useAnimation({ interval: 80, isActive: true });
  const theme = useTheme();
  return (
    <Text color={toneColor(tone, theme).hex}>{spinnerGlyph(true, frame)}</Text>
  );
}

function IdleSpinner({ tone }: { tone: Tone }): ReactNode {
  const theme = useTheme();
  return (
    <Text color={toneColor(tone, theme).hex}>{spinnerGlyph(false, 0)}</Text>
  );
}
