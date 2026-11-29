import { Box, Text, useWindowSize } from "ink";
import type { ReactNode } from "react";
import { GLYPH, truncate } from "@morse/ui";
import type { SlashMenu } from "../input/slash";
import { useTheme } from "../theme";
import type { ComposerState } from "../types";

type ComposerLine = {
  readonly lead: string;
  readonly before: string;
  readonly at: string;
  readonly after: string;
  readonly tail: string;
};

type ComposerView = {
  readonly lines: readonly ComposerLine[];
  readonly cursorLine: number;
};

const GUTTER = `${GLYPH.prompt} `;
const INDENT = " ".repeat(GUTTER.length);

function windowLine(line: string, cursor: number, width: number): ComposerLine {
  const bounded = Math.min(Math.max(cursor, 0), line.length);
  let start = 0;
  if (line.length > width) {
    const capacity = width - 2;
    start = Math.min(
      Math.max(0, bounded - Math.floor(capacity / 2)),
      line.length - capacity,
    );
  }
  const lead = start > 0 ? GLYPH.ellipsis : "";
  const room = width - lead.length;
  const end = line.length - start <= room ? line.length : start + room - 1;
  const tail = end < line.length ? GLYPH.ellipsis : "";
  const visible = line.slice(start, end);
  const visibleCursor = Math.max(0, Math.min(visible.length, bounded - start));
  return {
    lead,
    before: visible.slice(0, visibleCursor),
    at: visible.slice(visibleCursor, visibleCursor + 1),
    after: visible.slice(visibleCursor + 1),
    tail,
  };
}

function composerView(
  text: string,
  cursor: number,
  width: number,
): ComposerView {
  const lines = text.split("\n");
  const bounded = Math.min(Math.max(cursor, 0), text.length);
  let remaining = bounded;
  let cursorLine = 0;
  while (
    cursorLine < lines.length - 1 &&
    remaining > (lines[cursorLine] ?? "").length
  ) {
    remaining -= (lines[cursorLine] ?? "").length + 1;
    cursorLine += 1;
  }
  const cursorColumn = Math.min(remaining, (lines[cursorLine] ?? "").length);
  return {
    lines: lines.map((line, index) =>
      windowLine(line, index === cursorLine ? cursorColumn : 0, width),
    ),
    cursorLine,
  };
}

export function Composer({
  state,
  menu,
}: {
  state: ComposerState;
  menu: SlashMenu | null;
}): ReactNode {
  const theme = useTheme();
  const { columns } = useWindowSize();
  const boxWidth = Math.max(6, columns - 4);
  const lineWidth = Math.max(1, boxWidth - 2);
  const empty = state.text.length === 0;
  const showDraft = menu === null;
  const showCursor = !state.locked && !empty;
  const promptColor = state.locked
    ? theme.color.textFaint.hex
    : theme.color.accent.hex;
  const textColor = state.locked
    ? theme.color.textMuted.hex
    : theme.color.text.hex;
  const view = composerView(state.text, state.cursor, lineWidth);
  const menuWidth = Math.max(8, lineWidth - INDENT.length);

  return (
    <Box width={boxWidth} flexDirection="column">
      <Text color={theme.color.border.hex}>{GLYPH.rule.repeat(boxWidth)}</Text>
      {!showDraft ? null : empty ? (
        <Text color={theme.color.textFaint.hex}>
          <Text color={promptColor}>{GUTTER}</Text>
          {state.placeholder}
          {showCursor ? <Text inverse> </Text> : null}
        </Text>
      ) : (
        view.lines.map((line, index) => (
          <Text key={index} color={textColor}>
            {index === 0 ? <Text color={promptColor}>{GUTTER}</Text> : INDENT}
            {line.lead === "" ? null : (
              <Text color={theme.color.textFaint.hex}>{line.lead}</Text>
            )}
            {line.before}
            {showCursor && index === view.cursorLine ? (
              <Text inverse>{line.at === "" ? " " : line.at}</Text>
            ) : (
              line.at
            )}
            {line.after}
            {line.tail === "" ? null : (
              <Text color={theme.color.textFaint.hex}>{line.tail}</Text>
            )}
          </Text>
        ))
      )}
      {menu === null ? null : (
        <Box flexDirection="column">
          {menu.items.map((item, index) => {
            const selected = index === menu.selected;
            const label =
              item.label.length > 24
                ? `${item.label.slice(0, 23)}…`
                : item.label;
            const summaryWidth = Math.max(4, menuWidth - label.length - 3);
            const summary = truncate(item.summary, summaryWidth);
            return (
              <Box
                key={item.key}
                width={lineWidth}
                backgroundColor={
                  selected ? theme.color.userBubbleBg.hex : undefined
                }
              >
                <Text>
                  <Text color={theme.color.textFaint.hex}>{INDENT}</Text>
                  <Text
                    color={
                      selected
                        ? theme.color.userBubbleText.hex
                        : theme.color.text.hex
                    }
                  >
                    {label}
                  </Text>
                  <Text
                    color={
                      selected
                        ? theme.color.userBubbleText.hex
                        : theme.color.textMuted.hex
                    }
                  >
                    {summary.length > 0 ? `  ${summary}` : ""}
                  </Text>
                </Text>
              </Box>
            );
          })}
        </Box>
      )}
      <Text color={theme.color.border.hex}>{GLYPH.rule.repeat(boxWidth)}</Text>
    </Box>
  );
}
