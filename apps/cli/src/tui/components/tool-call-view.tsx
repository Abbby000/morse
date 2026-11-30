import { Box, Text, useWindowSize } from "ink";
import { toneRole, truncate } from "@morse/ui";
import { useTheme } from "../theme";
import type { ToolCallState } from "../types";
import { toolDetails, toolHeading } from "./tool-call-model";
import { DiffRow } from "./tool-diff";

export function ToolCallView({ call }: { call: ToolCallState }) {
  const theme = useTheme();
  const { columns } = useWindowSize();
  const heading = toolHeading(call);
  const color = heading.muted
    ? theme.color.textMuted.hex
    : theme.color.text.hex;
  const room = Math.max(12, columns - 6);

  return (
    <Box flexDirection="column" marginTop={1}>
      <Text color={color}>{`  {${truncate(heading.text, columns - 4)}}`}</Text>
      {toolDetails(call).map((line, index) =>
        line.kind === "diff" ? (
          <DiffRow
            key={index}
            oldText={line.oldText ?? ""}
            newText={line.newText ?? ""}
            columns={columns}
          />
        ) : (
          <Text key={index} color={theme.color[toneRole(line.tone)].hex}>
            {`    ${truncate(line.text, room)}`}
          </Text>
        ),
      )}
    </Box>
  );
}
