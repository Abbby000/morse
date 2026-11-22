import { Box, Text } from "ink";
import type { ReactNode } from "react";
import { GLYPH } from "@morse/ui";
import { useTheme } from "../theme";
import type { ApprovalChoice, ApprovalState } from "../types";

const LABEL: Record<ApprovalChoice, string> = {
  allow_once: "allow once",
  allow_session: "allow for session",
  deny: "deny",
};

/** The one blocking question: may this command run? */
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
      <Text>
        {approval.choices.map((choice, index) => {
          const selected = index === approval.selected;
          const color =
            choice === "deny"
              ? theme.color.danger.hex
              : theme.color.success.hex;
          return (
            <Text
              key={choice}
              color={selected ? color : theme.color.textMuted.hex}
              bold={selected}
            >
              {selected ? GLYPH.active : GLYPH.idle} {LABEL[choice]}
              {index < approval.choices.length - 1 ? "   " : ""}
            </Text>
          );
        })}
      </Text>
      <Text color={theme.color.textFaint.hex}>
        arrows select · enter confirm · esc deny · 1-3 quick pick
      </Text>
    </Box>
  );
}
