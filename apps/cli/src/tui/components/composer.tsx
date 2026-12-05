import { Box, Text, useAnimation } from "ink";
import type { ReactNode } from "react";
import { GLYPH } from "@morse/ui/glyphs";
import { truncate } from "@morse/ui/format";
import { useContentWidth } from "../terminal/content-width";
import { composerView } from "../composer-view";
import type { SlashMenu } from "../input/slash";
import { useTheme } from "../theme";
import type { ComposerState } from "../types";

const GUTTER = `${GLYPH.prompt} `;
const INDENT = " ".repeat(GUTTER.length);
const BLINK_INTERVAL_MS = 500;

/** The cursor is a block on even animation frames, hidden on odd ones. */
export function cursorVisible(frame: number, locked: boolean): boolean {
  return !locked && frame % 2 === 0;
}

export function Composer({
  state,
  menu,
}: {
  state: ComposerState;
  menu: SlashMenu | null;
}): ReactNode {
  const theme = useTheme();
  const columns = useContentWidth();
  const { frame } = useAnimation({
    interval: BLINK_INTERVAL_MS,
    isActive: !state.locked,
  });
  const cursorOn = cursorVisible(frame, state.locked);
  const boxWidth = Math.max(6, columns - 4);
  const lineWidth = Math.max(1, boxWidth - 2);
  const empty = state.text.length === 0;
  const showDraft = menu === null;
  const promptColor = state.locked
    ? theme.color.textFaint.hex
    : theme.color.accent.hex;
  const textColor = state.locked
    ? theme.color.textMuted.hex
    : theme.color.text.hex;
  const view = composerView(state.text, state.cursor, lineWidth);
  const menuWidth = Math.max(8, lineWidth - INDENT.length);

  return (
    <Box width={boxWidth} flexDirection="column" flexShrink={0}>
      <Text color={theme.color.border.hex}>{GLYPH.rule.repeat(boxWidth)}</Text>
      {!showDraft ? null : empty ? (
        <Text>
          <Text color={promptColor}>{GUTTER}</Text>
          {cursorOn ? <Text inverse> </Text> : " "}
        </Text>
      ) : (
        view.lines.map((line, index) => (
          <Text key={index} color={textColor}>
            {index === 0 ? <Text color={promptColor}>{GUTTER}</Text> : INDENT}
            {line.lead === "" ? null : (
              <Text color={theme.color.textFaint.hex}>{line.lead}</Text>
            )}
            {line.before}
            {cursorOn && index === view.cursorLine ? (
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
            const inkColor = selected
              ? theme.color.userBubbleText.hex
              : theme.color.text.hex;
            return (
              <Box
                key={item.key}
                width={lineWidth}
                backgroundColor={
                  selected ? theme.color.userBubbleBg.hex : undefined
                }
              >
                <Text>
                  <Text
                    color={
                      selected
                        ? theme.color.accent.hex
                        : theme.color.textFaint.hex
                    }
                  >
                    {selected ? GUTTER : INDENT}
                  </Text>
                  <Text color={inkColor}>{label}</Text>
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
      {state.queued.length === 0 ? null : (
        <Text color={theme.color.textFaint.hex}>
          {`${state.queued.length} queued`}
        </Text>
      )}
      <Text color={theme.color.border.hex}>{GLYPH.rule.repeat(boxWidth)}</Text>
    </Box>
  );
}
