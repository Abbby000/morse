import { Box, Text, useWindowSize } from "ink";
import stringWidth from "string-width";
import type { ReactNode } from "react";
import {
  contextBarColor,
  contextBarLabel,
  usagePercentage,
} from "@morse/ui/context-bar";
import {
  branchLabel,
  displayPath,
  formatTokens,
  truncate,
} from "@morse/ui/format";
import { GLYPH } from "@morse/ui/glyphs";
import { useContentWidth } from "../terminal/content-width";
import { homeDirectory } from "../env";
import { logoRows } from "../logo";
import { useTheme } from "../theme";

const KEY_PREFIXES = [
  "alt+enter",
  "ctrl+c",
  "ctrl+t",
  "enter",
  "esc",
  "tab",
  "space",
] as const;

function hintSegment(segment: string): string {
  for (const prefix of KEY_PREFIXES) {
    if (segment.startsWith(`${prefix} `)) {
      return `${prefix}:${segment.slice(prefix.length + 1)}`;
    }
  }
  return segment;
}

/**
 * The shortcuts bar line. Each hint reads `keys:label` with no space after
 * the colon, joined by two spaces, a bar, and two spaces. Painting stops at
 * the first segment that would overflow the row.
 */
export function shortcutsBarText(hint: string, width: number): string {
  if (width <= 0) return "";
  let built = "";
  for (const segment of hint.split(" · ")) {
    const piece = hintSegment(segment.trim());
    if (piece === "") continue;
    const candidate =
      built === "" ? piece : `${built}  ${GLYPH.quoteBar}  ${piece}`;
    if (stringWidth(candidate) <= width) {
      built = candidate;
      continue;
    }
    if (built === "") built = truncate(piece, width);
    break;
  }
  return built;
}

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

export function Rule(): ReactNode {
  const columns = useContentWidth();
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
  branch,
  contextPercent,
  contextTokens,
  contextTotal,
  reservedWidth = 0,
}: {
  cwd: string;
  model: string;
  effort?: string | undefined;
  /** Repository branch at the left of the row, grok location line. */
  branch?: string | undefined;
  contextPercent: number;
  contextTokens: number;
  /** The model window. When known the label is grok's `used / total`. */
  contextTotal?: number | undefined;
  reservedWidth?: number | undefined;
}): ReactNode {
  const theme = useTheme();
  const columns = useContentWidth();
  const clamped = Math.min(100, Math.max(0, contextPercent));
  const grokLabel =
    contextTotal !== undefined && contextTotal > 0
      ? contextBarLabel(contextTokens, contextTotal)
      : null;
  const tokenCount = contextTokens > 0 ? formatTokens(contextTokens) : "-";
  const tokenLabel = grokLabel ?? `${tokenCount} (${clamped}%)`;
  const tokenColor =
    grokLabel !== null && contextTotal !== undefined
      ? contextBarColor(usagePercentage(contextTokens, contextTotal), theme)
      : theme.color.textMuted.hex;
  const suffix = ` · ${model}${effort ? ` "${effort}"` : ""}  ${tokenLabel}`;
  const branchText = branch === undefined ? "" : branchLabel(branch);
  const prefixWidth = branchText === "" ? 0 : stringWidth(branchText) + 3;
  const pathWidth = Math.max(
    12,
    Math.min(
      columns - 3 - stringWidth(suffix) - reservedWidth - prefixWidth,
      30,
    ),
  );
  const path = truncateLeft(displayPath(cwd, homeDirectory()), pathWidth);
  return (
    <Box>
      <Text>
        {branchText === "" ? null : (
          <>
            <Text color={theme.color.textFaint.hex}>{branchText}</Text>
            <Text color={theme.color.textFaint.hex}>{" · "}</Text>
          </>
        )}
        <Text color={theme.color.textMuted.hex}>{path}</Text>
        <Text color={theme.color.textFaint.hex}>{" · "}</Text>
        <Text color={theme.color.text.hex}>{model}</Text>
        {effort ? (
          <Text color={theme.color.textMuted.hex}>{` "${effort}"`}</Text>
        ) : null}
        <Text color={theme.color.textFaint.hex}>{"  "}</Text>
        <Text color={tokenColor}>{tokenLabel}</Text>
      </Text>
    </Box>
  );
}

export function Header({ hint }: { hint: string }): ReactNode {
  const theme = useTheme();
  const columns = useContentWidth();
  const { rows } = useWindowSize();
  const mark = logoRows(columns, rows);
  return (
    <Box flexDirection="column">
      {mark.map((row, index) => (
        <Text key={index} color={theme.color.accent.hex}>
          {row}
        </Text>
      ))}
      <Text color={theme.color.textFaint.hex}>
        {shortcutsBarText(hint, Math.max(10, columns - 4))}
      </Text>
    </Box>
  );
}
