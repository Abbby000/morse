import { Box, Text, useWindowSize } from "ink";
import stringWidth from "string-width";
import type { ReactNode } from "react";
import { displayPath, formatTokens, truncate } from "@morse/ui/format";
import { GLYPH } from "@morse/ui/glyphs";
import { homeDirectory } from "../env";
import { useTheme } from "../theme";

const ALT_ENTER = "alt+enter newline";

/** Keeps the file end of a path when the status bar has no room for its head. */
function truncateLeft(text: string, width: number): string {
  if (width <= 0) return "";
  if (stringWidth(text) <= width) return text;
  if (width === 1) return GLYPH.ellipsis;
  const clusters = text.match(/\P{M}\p{M}*/gu) ?? [...text];
  let kept = "";
  let used = 0;
  for (let i = clusters.length - 1; i >= 0; i -= 1) {
    const cluster = clusters[i] ?? "";
    const cells = stringWidth(cluster);
    if (used + cells > width - 1) break;
    kept = cluster + kept;
    used += cells;
  }
  return `${GLYPH.ellipsis}${kept}`;
}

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
  const tokenCount = contextTokens > 0 ? formatTokens(contextTokens) : "-";
  const tokenLabel = `${tokenCount} (${clamped}%)`;
  const suffix = ` · ${model}${effort ? ` "${effort}"` : ""}  ${tokenLabel}`;
  const pathWidth = Math.max(
    12,
    Math.min(columns - 3 - stringWidth(suffix), 30),
  );
  const path = truncateLeft(displayPath(cwd, homeDirectory()), pathWidth);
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
