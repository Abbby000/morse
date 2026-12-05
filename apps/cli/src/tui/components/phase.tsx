import { Box, Text, useAnimation } from "ink";
import type { ReactNode } from "react";
import { formatDuration, formatTurnTokens } from "@morse/ui/format";
import { GLYPH, SPINNER_FRAMES } from "@morse/ui/glyphs";
import { ACTIVE_PHASES } from "../state/state";
import { useTheme } from "../theme";
import type { RunPhase } from "../types";
import type { Usage } from "@morse/core";
import { Spinner } from "./spinner";

const PHASE_LABEL: Record<RunPhase, string> = {
  idle: "",
  thinking: "morsing",
  streaming: "morsing",
  tool_running: "morsing",
  awaiting_approval: "waiting for you",
  compacting: "morsing",
  completed: "",
  error: "error",
  cancelled: "cancelled",
};

export function phaseLabel(phase: RunPhase): string {
  return PHASE_LABEL[phase];
}

/** Blank row between the response and its status line. */
const STATUS_GAP = 1;

export function RunStatus({
  phase,
  startedAt,
  usage,
  durationMs,
}: {
  phase: RunPhase;
  startedAt: number;
  usage: Usage;
  durationMs?: number;
}): ReactNode {
  if (phase === "completed") return <MorsedLine durationMs={durationMs} />;
  if (phaseLabel(phase) === "") return null;
  return (
    <Box marginTop={STATUS_GAP}>
      <PhaseIndicator phase={phase} startedAt={startedAt} usage={usage} />
    </Box>
  );
}

function MorsedLine({ durationMs }: { durationMs?: number }): ReactNode {
  const theme = useTheme();
  const spinner = SPINNER_FRAMES[0] ?? GLYPH.active;
  return (
    <Box marginTop={STATUS_GAP}>
      <Text color={theme.color.textMuted.hex}>
        {spinner} morsed for {formatDuration(durationMs ?? 0)}
      </Text>
    </Box>
  );
}

export function PhaseIndicator({
  phase,
  startedAt,
  usage,
}: {
  phase: RunPhase;
  startedAt: number;
  usage: Usage;
}): ReactNode {
  const theme = useTheme();
  const label = phaseLabel(phase);
  const active = ACTIVE_PHASES.has(phase);
  const terminalFailure = phase === "error" || phase === "cancelled";
  const { time } = useAnimation({ interval: 1000, isActive: active });
  if (label === "") return null;
  const elapsed = formatDuration(Math.max(time, Date.now() - startedAt));
  const total = usage.inputTokens + usage.outputTokens;
  const tokens = formatTurnTokens(total);
  return (
    <Box flexDirection="row" justifyContent="space-between">
      <Text>
        {terminalFailure ? (
          <Text color={theme.color.danger.hex}>{GLYPH.failed}</Text>
        ) : (
          <Spinner active={active} tone="accent" />
        )}
        <Text
          color={
            terminalFailure ? theme.color.danger.hex : theme.color.textMuted.hex
          }
        >
          {" "}
          {label === "morsing" ? <MorsingShimmer active={active} /> : label}
        </Text>
      </Text>
      {active ? (
        <Text color={theme.color.textFaint.hex}>
          {elapsed}
          {total > 0 ? ` ${GLYPH.tokenArrow}${tokens}` : ""}
        </Text>
      ) : null}
    </Box>
  );
}

/** One palette step per frame, so the highlight travels instead of jumping. */
export function shimmerOffset(frame: number, count: number): number {
  if (count <= 0) return 0;
  return ((frame % count) + count) % count;
}

const SHIMMER_INTERVAL_MS = 120;

function MorsingShimmer({ active }: { active: boolean }): ReactNode {
  const theme = useTheme();
  const { frame } = useAnimation({
    interval: SHIMMER_INTERVAL_MS,
    isActive: active,
  });
  const shades = [
    theme.color.background.hex,
    theme.color.surface.hex,
    theme.color.surfaceRaised.hex,
    theme.color.borderStrong.hex,
    theme.color.surfaceRaised.hex,
    theme.color.surface.hex,
    theme.color.background.hex,
  ];
  const offset = shimmerOffset(frame, shades.length);
  return (
    <Text>
      {"morsing".split("").map((char, index) => (
        <Text
          key={index}
          color={theme.color.text.hex}
          backgroundColor={shades[(index + offset) % shades.length]}
        >
          {char}
        </Text>
      ))}
    </Text>
  );
}
