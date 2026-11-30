import { Box, Text, useAnimation } from "ink";
import type { ReactNode } from "react";
import { formatDuration, formatTokens } from "@morse/ui/format";
import { GLYPH, SPINNER_FRAMES } from "@morse/ui/glyphs";
import { ACTIVE_PHASES } from "../state";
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
    <Box paddingX={1}>
      <PhaseIndicator phase={phase} startedAt={startedAt} usage={usage} />
    </Box>
  );
}

function MorsedLine({ durationMs }: { durationMs?: number }): ReactNode {
  const theme = useTheme();
  const spinner = SPINNER_FRAMES[0] ?? GLYPH.active;
  return (
    <Box paddingX={1}>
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
  const tokens = formatTokens(usage.inputTokens + usage.outputTokens);
  return (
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
      {active ? (
        <Text color={theme.color.textFaint.hex}>
          {" "}
          ({tokens} · {elapsed})
        </Text>
      ) : null}
    </Text>
  );
}

function MorsingShimmer({ active }: { active: boolean }): ReactNode {
  const theme = useTheme();
  const { time } = useAnimation({ interval: 320, isActive: active });
  const shades = [
    theme.color.background.hex,
    theme.color.surface.hex,
    theme.color.surfaceRaised.hex,
    theme.color.borderStrong.hex,
    theme.color.textFaint.hex,
    theme.color.borderStrong.hex,
    theme.color.surfaceRaised.hex,
  ];
  const offset = Math.floor(time) % shades.length;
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
