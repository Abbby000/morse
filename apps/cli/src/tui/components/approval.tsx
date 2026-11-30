import { Box, Text } from "ink";
import type { ReactNode } from "react";
import { GLYPH } from "@morse/ui/glyphs";
import { APPROVAL_HINT, APPROVAL_LABEL } from "../approval-labels";
import { useTheme } from "../theme";
import type { ApprovalState } from "../types";

export function ApprovalView({
  approval,
}: {
  approval: ApprovalState;
}): ReactNode {
  const theme = useTheme();
  return (
    <Box flexDirection="column" paddingX={1} marginTop={1}>
      <Text bold color={theme.color.warning.hex}>
        ! permission required
      </Text>
      <Text color={theme.color.textMuted.hex}>
        $ {approval.request.command}
      </Text>
      {approval.request.cwd.length > 0 ? (
        <Text color={theme.color.textFaint.hex}> {approval.request.cwd}</Text>
      ) : null}
      <Box flexDirection="column">
        {approval.choices.map((choice, index) => {
          const selected = index === approval.selected;
          const color =
            choice === "deny"
              ? theme.color.danger.hex
              : theme.color.success.hex;
          const label = APPROVAL_LABEL[choice];
          return (
            <Text key={choice}>
              <Text bold color={selected ? color : theme.color.textMuted.hex}>
                {selected ? GLYPH.active : GLYPH.idle} {index + 1} {label.label}
              </Text>
              <Text color={theme.color.textFaint.hex}>
                {" - "}
                {label.consequence}
              </Text>
            </Text>
          );
        })}
      </Box>
      <Text color={theme.color.textFaint.hex}>{APPROVAL_HINT}</Text>
    </Box>
  );
}
