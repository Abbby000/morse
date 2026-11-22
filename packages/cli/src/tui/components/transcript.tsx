import { Box, Text } from "ink";
import type { ReactNode } from "react";
import { GLYPH, formatDuration, formatTokens } from "@morse/ui";
import { useTheme } from "../theme";
import type { TranscriptItem } from "../types";
import { Markdown } from "./markdown";
import { ToolGroupView } from "./tool-group";

/** One transcript item, live or settled. */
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
          <Markdown text={item.text} />
        </Box>
      );
    case "reasoning":
      return reasoning ? <ReasoningView text={item.text} /> : null;
    case "tool":
      return <ToolGroupView calls={[item.call]} />;
    case "tool_group":
      return <ToolGroupView calls={item.calls} />;
    case "system":
      return <SystemLine variant={item.variant} text={item.text} />;
    case "run_summary":
      return <RunSummary item={item} />;
    default: {
      const exhaustive: never = item;
      return exhaustive;
    }
  }
}

/** The close of a run: what it cost, in numbers a person can read. */
function RunSummary({
  item,
}: {
  item: Extract<TranscriptItem, { kind: "run_summary" }>;
}): ReactNode {
  const theme = useTheme();
  const text = runSummaryText(item);
  return (
    <Text color={theme.color.textFaint.hex}>
      {" "}
      {GLYPH.separator} {text}
    </Text>
  );
}

function runSummaryText(
  item: Extract<TranscriptItem, { kind: "run_summary" }>,
): string {
  const parts = [
    `${item.turns} ${item.turns === 1 ? "turn" : "turns"}`,
    `${formatTokens(item.usage.inputTokens)} in / ${formatTokens(item.usage.outputTokens)} out`,
    `ctx ${item.contextPercent}%`,
    formatDuration(item.durationMs),
  ];
  if (item.stopReason !== "end_turn") parts.push(item.stopReason);
  return parts.join(" · ");
}

/** The user's message: a full-width box, like the composer box, no left block glyph. */
function UserBubble({ text }: { text: string }): ReactNode {
  const theme = useTheme();
  const lines = text.split("\n");
  return (
    <Box flexDirection="column" marginTop={1} width="100%">
      {lines.map((line, index) => (
        <Box
          key={index}
          width="100%"
          backgroundColor={theme.color.userBubbleBg.hex}
        >
          <Text color={theme.color.userBubbleText.hex}>
            {" "}
            {line === "" ? " " : line}{" "}
          </Text>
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
    <Box flexDirection="column" marginTop={1} paddingLeft={2}>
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
  return (
    <Text color={tone}>
      {" "}
      {marker} {text}
    </Text>
  );
}
