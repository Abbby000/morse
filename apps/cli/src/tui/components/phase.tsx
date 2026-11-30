import { Box, Text, useAnimation } from "ink";
import type { ReactNode } from "react";
import { formatDuration, GLYPH } from "@morse/ui";
import { ACTIVE_PHASES } from "../state";
import { useTheme } from "../theme";
import type { RunPhase } from "../types";
import { Spinner } from "./spinner";

const PHASE_LABEL: Record<RunPhase, string> = {
  idle: "ready",
  thinking: "thinking",
  streaming: "writing",
  tool_running: "running tool",
  awaiting_approval: "waiting for you",
  compacting: "compacting",
  completed: "ready",
  error: "error",
  cancelled: "cancelled",
};

export function phaseLabel(phase: RunPhase): string {
  return phase === "idle" || phase === "completed" ? "" : PHASE_LABEL[phase];
}

export function RunStatus({
  phase,
  startedAt,
}: {
  phase: RunPhase;
  startedAt: number;
}): ReactNode {
  if (phaseLabel(phase) === "") return null;
  return (
    <Box paddingX={1}>
      <PhaseIndicator phase={phase} startedAt={startedAt} />
    </Box>
  );
}

export function PhaseIndicator({
  phase,
  startedAt,
}: {
  phase: RunPhase;
  startedAt: number;
}): ReactNode {
  const theme = useTheme();
  const label = phaseLabel(phase);
  const active = ACTIVE_PHASES.has(phase);
  const terminalFailure = phase === "error" || phase === "cancelled";
  const { time } = useAnimation({ interval: 1000, isActive: active });
  if (label === "") return null;
  const elapsed = formatDuration(Math.max(time, Date.now() - startedAt));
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
        {label}
      </Text>
      {active ? (
        <Text color={theme.color.textFaint.hex}> {elapsed}</Text>
      ) : null}
    </Text>
  );
}
