import { Box, Text, useAnimation, useWindowSize } from "ink";
import type { ReactNode } from "react";
import { displayPath, formatDuration, GLYPH, truncate } from "@morse/ui";
import { homeDirectory } from "../env";
import { useTheme } from "../theme";
import type { RunPhase } from "../types";
import { Spinner } from "./spinner";

/** The only border the interface draws: a full-width top or bottom rule. */
export function Rule(): ReactNode {
  const { columns } = useWindowSize();
  const theme = useTheme();
  return (
    <Text color={theme.color.border.hex}>
      {GLYPH.rule.repeat(Math.max(1, columns))}
    </Text>
  );
}

export function Header({
  cwd,
  model,
  effort,
}: {
  cwd: string;
  model: string;
  effort?: string | undefined;
}): ReactNode {
  const theme = useTheme();
  const { columns } = useWindowSize();
  const path = displayPath(cwd, homeDirectory(), Math.max(12, columns - 24));
  const meta = [model, effort].filter((part) => part !== undefined).join(" · ");
  return (
    <Box justifyContent="space-between" paddingX={1}>
      <Text>
        <Text bold color={theme.color.accent.hex}>
          morse
        </Text>
        <Text color={theme.color.textFaint.hex}> {path}</Text>
      </Text>
      <Text color={theme.color.textMuted.hex}>{meta}</Text>
    </Box>
  );
}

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

const ACTIVE: ReadonlySet<RunPhase> = new Set<RunPhase>([
  "thinking",
  "streaming",
  "tool_running",
  "awaiting_approval",
  "compacting",
]);

export function StatusBar({
  phase,
  startedAt,
  hint,
  contextPercent,
}: {
  phase: RunPhase;
  startedAt: number;
  hint: string;
  contextPercent: number;
}): ReactNode {
  const theme = useTheme();
  const active = ACTIVE.has(phase);
  const label = PHASE_LABEL[phase];
  const { time } = useAnimation({ interval: 1000, isActive: active });
  const elapsed = formatDuration(Math.max(time, Date.now() - startedAt));
  return (
    <Box justifyContent="space-between" paddingX={1}>
      <Text>
        <Spinner
          active={active}
          tone={phase === "error" ? "danger" : "accent"}
        />
        <Text
          color={
            phase === "error"
              ? theme.color.danger.hex
              : theme.color.textMuted.hex
          }
        >
          {" "}
          {label}
        </Text>
        {active ? (
          <Text color={theme.color.textFaint.hex}> {elapsed}</Text>
        ) : null}
        {contextPercent > 0 ? (
          <Text color={theme.color.textFaint.hex}>
            {" "}
            · ctx {contextPercent}%
          </Text>
        ) : null}
      </Text>
      {active ? <Text color={theme.color.textFaint.hex}>{hint}</Text> : null}
    </Box>
  );
}

/** The head page: app logo, welcome, and the useful info — shown on a fresh session. */
export function Welcome(): ReactNode {
  const theme = useTheme();
  const { columns } = useWindowSize();
  return (
    <Box flexDirection="column" marginTop={1}>
      <Text bold color={theme.color.accent.hex}>
        Welcome — morse is ready
      </Text>
      <Text color={theme.color.textMuted.hex}>
        {truncate(
          "enter to send · esc clears input · /help · /status · /theme",
          Math.max(8, columns - 2),
        )}
      </Text>
    </Box>
  );
}
