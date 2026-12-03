import { Box, Text } from "ink";
import type { ReactNode } from "react";
import { GLYPH } from "@morse/ui/glyphs";
import { formatDuration, formatTokens } from "@morse/ui/format";
import { useTheme } from "../theme";
import type { TranscriptItem } from "../types";
import { Markdown } from "./markdown";
import { ToolGroupView } from "./tool-group";

export function TranscriptItemView({
  item,
  reasoning,
}: {
  item: TranscriptItem;
  reasoning: boolean;
}): ReactNode {
  switch (item.kind) {
    case "user":
      return <UserBubble text={item.text} />;
    case "assistant":
      return (
        <Box flexDirection="column" marginTop={1}>
          <Markdown text={item.text} streaming={item.streaming} />
        </Box>
      );
    case "reasoning":
      return reasoning ? <ReasoningView text={item.text} /> : null;
    case "tool_group":
      return <ToolGroupView calls={item.calls} />;
    case "system":
      return <SystemLine variant={item.variant} text={item.text} />;
    case "run_summary":
      return null;
    default: {
      const exhaustive: never = item;
      return exhaustive;
    }
  }
}

export function runSummaryText(
  item: Extract<TranscriptItem, { kind: "run_summary" }>,
): string {
  const seconds = item.durationMs / 1000;
  const tokensPerSec =
    seconds > 0
      ? `${(item.usage.outputTokens / seconds).toFixed(1)} tok/s`
      : "0.0 tok/s";
  return `${formatTokens(item.usage.outputTokens)} ${GLYPH.separator} ${tokensPerSec} ${GLYPH.separator} ${formatDuration(item.durationMs)}`;
}

export function RunSummaryLine({
  item,
}: {
  item: Extract<TranscriptItem, { kind: "run_summary" }>;
}): ReactNode {
  const theme = useTheme();
  const seconds = item.durationMs / 1000;
  const tokensPerSec =
    seconds > 0
      ? `${(item.usage.outputTokens / seconds).toFixed(1)} tok/s`
      : "0.0 tok/s";
  return (
    <Text color={theme.color.textMuted.hex}>
      {formatTokens(item.usage.outputTokens)}
      <Text color={theme.color.textFaint.hex}>{` ${GLYPH.separator} `}</Text>
      {tokensPerSec}
      <Text color={theme.color.textFaint.hex}>{` ${GLYPH.separator} `}</Text>
      {formatDuration(item.durationMs)}
    </Text>
  );
}

function UserBubble({ text }: { text: string }): ReactNode {
  const theme = useTheme();
  const lines = text.split("\n");
  const gutter = `${GLYPH.prompt} `;
  const indent = " ".repeat(gutter.length);
  return (
    <Box flexDirection="column" marginTop={1} width="100%">
      {lines.map((line, index) => (
        <Box key={index} flexDirection="row" width="100%" paddingRight={1}>
          <Box
            width={gutter.length}
            flexShrink={0}
            backgroundColor={theme.color.userBubbleBg.hex}
          >
            <Text color={theme.color.accent.hex}>
              {index === 0 ? gutter : indent}
            </Text>
          </Box>
          <Box flexGrow={1} backgroundColor={theme.color.userBubbleBg.hex}>
            <Text color={theme.color.userBubbleText.hex}>
              {line === "" ? " " : line}{" "}
            </Text>
          </Box>
        </Box>
      ))}
    </Box>
  );
}

function ReasoningView({ text }: { text: string }): ReactNode {
  const theme = useTheme();
  const lines = text.split("\n").filter((line) => line.trim().length > 0);
  const shown = lines.slice(0, 4);
  const hidden = lines.length - shown.length;
  return (
    <Box flexDirection="column" marginTop={1}>
      {shown.map((line, index) => (
        <Text key={index} italic color={theme.color.textFaint.hex}>
          {line}
        </Text>
      ))}
      {hidden > 0 ? (
        <Text color={theme.color.textFaint.hex}>
          {GLYPH.ellipsis} {hidden} more line{hidden === 1 ? "" : "s"}
        </Text>
      ) : null}
    </Box>
  );
}

function SystemLine({
  variant,
  text,
}: {
  variant: "info" | "warn" | "error" | "compaction" | "reload";
  text: string;
}): ReactNode {
  const theme = useTheme();
  const tone =
    variant === "error"
      ? theme.color.danger.hex
      : variant === "warn"
        ? theme.color.warning.hex
        : theme.color.textFaint.hex;
  const marker =
    variant === "error" || variant === "warn" ? "!" : GLYPH.separator;
  const lines = text.split("\n");
  if (lines.length > 1) {
    return (
      <Box flexDirection="column">
        {lines.map((line, index) => (
          <Text key={index} color={tone}>
            {line}
          </Text>
        ))}
      </Box>
    );
  }
  return (
    <Box>
      <Text color={tone}>
        {marker} {text}
      </Text>
    </Box>
  );
}
