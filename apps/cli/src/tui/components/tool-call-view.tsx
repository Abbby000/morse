import { Box, Text } from "ink";
import { toneRole, truncate } from "@morse/ui";
import { GLYPH } from "@morse/ui/glyphs";
import { useContentWidth } from "../terminal/content-width";
import { useTheme } from "../theme";
import type { ToolCallState } from "../types";
import { toolDetails, toolHeading } from "./tool-call-model";
import { DiffRow } from "./tool-diff";

/** Blank rows between consecutive tool calls. */
const TOOL_CALL_GAP = 1;

/**
 * How many output lines were dropped by the detail limit. Read, list, edit
 * and write build their details from other fields, so they have no output
 * count to compare against.
 */
function hiddenDetailLines(call: ToolCallState, shown: number): number {
  const result = call.result;
  if (shown === 0 || result === undefined || !result.ok) return 0;
  const name = call.info.name;
  if (
    name === "read" ||
    name === "list" ||
    name === "edit" ||
    name === "write"
  ) {
    return 0;
  }
  const total = result.output
    .split("\n")
    .filter((line) => line.trim().length > 0).length;
  return Math.max(0, total - shown);
}

export function ToolCallView({ call }: { call: ToolCallState }) {
  const theme = useTheme();
  const columns = useContentWidth();
  const heading = toolHeading(call);
  const color = heading.muted
    ? theme.color.textMuted.hex
    : theme.color.text.hex;
  const dotColor =
    call.phase === "failed" || call.phase === "denied"
      ? theme.color.danger.hex
      : call.phase === "done"
        ? theme.color.success.hex
        : call.phase === "running"
          ? theme.color.accent.hex
          : theme.color.text.hex;
  const room = Math.max(12, columns - 6);
  const details = toolDetails(call);
  const hidden = hiddenDetailLines(call, details.length);

  const rail = <Text color={dotColor}>{`${GLYPH.entryRail} `}</Text>;

  return (
    <Box flexDirection="column" marginTop={TOOL_CALL_GAP}>
      <Text color={color}>
        {rail}
        <Text color={dotColor}>{GLYPH.toolDot} </Text>
        {`{${truncate(heading.text, columns - 6)}}`}
      </Text>
      {details.map((line, index) =>
        line.kind === "diff" ? (
          <Box key={index} flexDirection="row">
            {rail}
            <DiffRow
              oldText={line.oldText ?? ""}
              newText={line.newText ?? ""}
              columns={columns}
            />
          </Box>
        ) : (
          <Text key={index} color={theme.color[toneRole(line.tone)].hex}>
            {rail}
            {`   ${truncate(line.text, room)}`}
          </Text>
        ),
      )}
      {hidden > 0 ? (
        <Text color={theme.color.textFaint.hex}>
          {rail}
          {`   ${GLYPH.ellipsis} ${hidden} more line${hidden === 1 ? "" : "s"}`}
        </Text>
      ) : null}
    </Box>
  );
}
