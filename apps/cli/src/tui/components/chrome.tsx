import { Box, Text, useWindowSize } from "ink";
import stringWidth from "string-width";
import type { ReactNode } from "react";
import { displayPath, formatTokens, GLYPH, truncate } from "@morse/ui";
import { homeDirectory } from "../env";
import { useTheme } from "../theme";

const ALT_ENTER = "alt+enter newline";

function fitHint(hint: string, width: number): string {
  if (hint.length <= width) return hint;
  const compact = hint.replaceAll(" · ", "·");
  if (compact.length <= width) return compact;
  const segment = compact.split("·").find((part) => part.includes(ALT_ENTER));
  if (segment !== undefined && segment.length <= width) return segment;
  return truncate(compact, width);
}

export function Rule(): ReactNode {
  const { columns } = useWindowSize();
  const theme = useTheme();
  return (
    <Text color={theme.color.border.hex}>
      {GLYPH.rule.repeat(Math.max(1, columns))}
    </Text>
  );
}

export function StatusBar({
  cwd,
  model,
  effort,
  contextPercent,
  contextTokens,
}: {
  cwd: string;
  model: string;
  effort?: string | undefined;
  contextPercent: number;
  contextTokens: number;
}): ReactNode {
  const theme = useTheme();
  const { columns } = useWindowSize();
  const clamped = Math.min(100, Math.max(0, contextPercent));
  const tokenLabel = `${formatTokens(contextTokens)} (${clamped}%)`;
  const suffix = ` · ${model}${effort ? ` "${effort}"` : ""}  ${tokenLabel}`;
  const pathWidth = Math.max(
    12,
    Math.min(columns - 3 - stringWidth(suffix), 30),
  );
  const path = displayPath(cwd, homeDirectory(), pathWidth);
  return (
    <Box>
      <Text>
        <Text color={theme.color.textMuted.hex}>{path}</Text>
        <Text color={theme.color.textFaint.hex}>{" · "}</Text>
        <Text color={theme.color.text.hex}>{model}</Text>
        {effort ? (
          <Text color={theme.color.textMuted.hex}>{` "${effort}"`}</Text>
        ) : null}
        <Text color={theme.color.textFaint.hex}>{"  "}</Text>
        <Text color={theme.color.textMuted.hex}>{tokenLabel}</Text>
      </Text>
    </Box>
  );
}

const WORDMARK = [
  "█▀▄▀█ █▀█ █▀▄ █▀▀ █▀▀",
  "█ ▀ █ █ █ █▀▄ ▀▀█ █▀▀",
  "▀   ▀ ▀▀▀ ▀ ▀ ▀▀▀ ▀▀▀",
] as const;

const WORDMARK_WIDTH = WORDMARK[0].length;

export function Header({ hint }: { hint: string }): ReactNode {
  const theme = useTheme();
  const { columns } = useWindowSize();
  const fits = columns >= WORDMARK_WIDTH + 2;
  return (
    <Box flexDirection="column" marginTop={1} paddingX={1}>
      {fits ? (
        WORDMARK.map((row) => (
          <Text key={row} color={theme.color.accent.hex}>
            {row}
          </Text>
        ))
      ) : (
        <Text bold color={theme.color.accent.hex}>
          morse
        </Text>
      )}
      <Text color={theme.color.textFaint.hex}>
        {fitHint(hint, Math.max(10, columns - 4))}
      </Text>
    </Box>
  );
}
