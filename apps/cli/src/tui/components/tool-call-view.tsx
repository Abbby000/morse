import { Box, Text, useAnimation } from "ink";
import { toneRole, truncate } from "@morse/ui";
import { GLYPH } from "@morse/ui/glyphs";
import { useContentWidth } from "../terminal/content-width";
import { useTheme } from "../theme";
import type { ToolCallState } from "../types";
import { toolDetails, toolHeading } from "./tool-call-model";
import { DiffRow } from "./tool-diff";

/** Blank rows between consecutive tool calls. */
const TOOL_CALL_GAP = 1;

const RAIL_WAVE_INTERVAL_MS = 120;

/** Shade slot for one rail cell in the running wave. Pure so tests can pin it. */
export function railShadeIndex(
  frame: number,
  row: number,
  shadeCount: number,
): number {
  if (shadeCount <= 0) return 0;
  const offset = (frame + row) % shadeCount;
  return offset < 0 ? offset + shadeCount : offset;
}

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
  const running = call.phase === "running";
  const { frame } = useAnimation({
    interval: RAIL_WAVE_INTERVAL_MS,
    isActive: running,
  });
  const shades = [
    theme.color.accent.hex,
    theme.color.text.hex,
    theme.color.textMuted.hex,
    theme.color.textFaint.hex,
    theme.color.textMuted.hex,
    theme.color.text.hex,
  ];
  const railFor = (row: number) => (
    <Text
      color={
        running
          ? (shades[railShadeIndex(frame, row, shades.length)] ?? dotColor)
          : dotColor
      }
    >
      {`${GLYPH.entryRail} `}
    </Text>
  );

  const rail = <Text color={dotColor}>{`${GLYPH.entryRail} `}</Text>;

  return (
    <Box flexDirection="column" marginTop={TOOL_CALL_GAP}>
      <Text color={color}>
        {railFor(0)}
        <Text color={dotColor}>{GLYPH.toolDot} </Text>
        {`{${truncate(heading.text, columns - 6)}}`}
      </Text>
      {details.map((line, index) =>
        line.kind === "diff" ? (
          <Box key={index} flexDirection="row">
            {railFor(index + 1)}
            <DiffRow
              oldText={line.oldText ?? ""}
              newText={line.newText ?? ""}
              columns={columns}
            />
          </Box>
        ) : (
          <Text key={index} color={theme.color[toneRole(line.tone)].hex}>
            {railFor(index + 1)}
            {`   ${truncate(line.text, room)}`}
          </Text>
        ),
      )}
      {hidden > 0 ? (
        <Text color={theme.color.textFaint.hex}>
          {railFor(details.length + 1)}
          {`   ${GLYPH.ellipsis} ${hidden} more line${hidden === 1 ? "" : "s"}`}
        </Text>
      ) : null}
    </Box>
  );
}
