import { Box, Text, useWindowSize } from "ink";
import type { ReactNode } from "react";
import {
  callStatusGlyph,
  callStatusTone,
  formatDuration,
  GLYPH,
  groupDetails,
  groupHeadline,
  groupMarker,
  groupTone,
  groupToolCalls,
  MAX_GROUP_DETAIL_LINES,
  toneColor,
  toneRole,
  truncate,
  type ToolGroup,
} from "@morse/ui";
import { useTheme } from "../theme";
import type { ToolCallState } from "../types";

/**
 * One settled run of tool calls. Calls are grouped by intent, each row keeps
 * one line, and only failures and command output earn detail lines.
 */
export function ToolGroupView({
  calls,
}: {
  calls: readonly ToolCallState[];
}): ReactNode {
  const groups = groupToolCalls(calls);
  return (
    <Box flexDirection="column" marginTop={1}>
      {groups.map((group, index) => (
        <GroupBlock key={index} group={group} />
      ))}
    </Box>
  );
}

function GroupBlock({ group }: { group: ToolGroup<ToolCallState> }): ReactNode {
  const theme = useTheme();
  const { columns } = useWindowSize();
  const tone = groupTone(group);
  const { details, hidden } = groupDetails(group, {
    perCall: 2,
    total: MAX_GROUP_DETAIL_LINES,
  });
  const duration = groupDuration(group);

  return (
    <Box flexDirection="column">
      <Text>
        <Text color={toneColor(tone, theme).hex}>{groupMarker()}</Text>
        <Text bold color={theme.color[toneRole(tone)].hex}>
          {" "}
          {groupHeadline(group)}
        </Text>
        {duration === undefined ? null : (
          <Text color={theme.color.textFaint.hex}>
            {" "}
            {GLYPH.separator} {duration}
          </Text>
        )}
      </Text>
      {group.calls.map((call, index) => {
        const room = Math.max(16, columns - call.info.name.length - 10);
        return (
          <Box key={call.id} flexDirection="column">
            <Text>
              {"  "}
              <Text color={toneColor(callStatusTone(call), theme).hex}>
                {callStatusGlyph(call)}
              </Text>
              <Text color={theme.color.text.hex}> {call.info.name}</Text>
              {call.summary === "" ? null : (
                <Text color={theme.color.textFaint.hex}>
                  {"  "}
                  {truncate(call.summary, room)}
                </Text>
              )}
            </Text>
            {(details[index]?.lines ?? []).map((line, lineIndex) => (
              <Text
                key={lineIndex}
                color={theme.color[toneRole(line.tone)].hex}
              >
                {"    "}
                {truncate(line.text, Math.max(16, columns - 6))}
              </Text>
            ))}
          </Box>
        );
      })}
      {hidden > 0 ? (
        <Text color={theme.color.textFaint.hex}>
          {"    "}
          {GLYPH.ellipsis} {hidden} more line{hidden === 1 ? "" : "s"}
        </Text>
      ) : null}
    </Box>
  );
}

/** How long a settled group took, when every call reported a finish. */
function groupDuration(group: ToolGroup<ToolCallState>): string | undefined {
  const finished = group.calls.map((call) => call.finishedAt);
  if (finished.some((value) => value === undefined)) return undefined;
  const start = Math.min(...group.calls.map((call) => call.startedAt));
  const end = Math.max(
    ...finished.filter((value): value is number => value !== undefined),
  );
  return formatDuration(end - start);
}
