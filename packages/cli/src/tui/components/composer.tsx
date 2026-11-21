import { Box, Text } from "ink";
import type { ReactNode } from "react";
import { GLYPH } from "@morse/ui";
import { useTheme } from "../theme";
import type { ComposerState } from "../types";

/**
 * The composer box: one rule above, one below, no side borders. The prompt
 * arrow marks the input and the cursor is a real block, so it reads the same
 * in light and dark themes.
 */
export function Composer({ state }: { state: ComposerState }): ReactNode {
  const theme = useTheme();
  const empty = state.text.length === 0;
  const cursor = Math.min(state.cursor, state.text.length);
  const before = state.text.slice(0, cursor);
  const at = state.text.slice(cursor, cursor + 1);
  const after = state.text.slice(cursor + 1);
  const showCursor = !state.locked;

  return (
    <Box>
      <Text color={theme.color.accent.hex}>{GLYPH.prompt} </Text>
      {empty ? (
        <Text color={theme.color.textFaint.hex}>
          {state.locked ? "" : state.placeholder}
          {showCursor ? <Text inverse> </Text> : null}
        </Text>
      ) : (
        <Text color={theme.color.text.hex}>
          {before}
          {showCursor ? (
            <Text inverse>{at === "" || at === "\n" ? " " : at}</Text>
          ) : null}
          {at === "\n" ? "\n" : ""}
          {after}
        </Text>
      )}
    </Box>
  );
}
