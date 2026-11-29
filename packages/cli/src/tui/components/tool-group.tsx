import { Box, Text, useWindowSize } from "ink";
import type { ReactNode } from "react";
import {
  callStatusGlyph,
  callStatusTone,
  callsTone,
  formatDuration,
  GLYPH,
  groupDetails,
  groupMarker,
  groupToolCalls,
  MAX_GROUP_DETAIL_LINES,
  toneColor,
  toneRole,
  toolRunHeadlineParts,
  truncate,
  type ToolGroup,
} from "@morse/ui";
import { useTheme } from "../theme";
import type { ToolCallState } from "../types";
import { Spinner } from "./spinner";

export function ToolGroupView({
  calls,
  expanded = false,
  header = true,
}: {
  calls: readonly ToolCallState[];
  expanded?: boolean;
  header?: boolean;
}): ReactNode {
  const groups = groupToolCalls(calls);
  return (
    <Box flexDirection="column" marginTop={1} paddingX={1}>
      {header ? <RunHeader calls={calls} expanded={expanded} /> : null}
      {groups.map((group, index) => (
        <CallRows key={index} group={group} expanded={expanded} />
      ))}
    </Box>
  );
}

function RunHeader({
  calls,
  expanded,
}: {
  calls: readonly ToolCallState[];
  expanded: boolean;
}): ReactNode {
  const theme = useTheme();
  const tone = callsTone(calls);
  const duration = callDuration(calls);
  const parts = toolRunHeadlineParts(calls);

  return (
    <Text>
      <Text color={toneColor(tone, theme).hex}>{groupMarker()}</Text>
      {parts.map((part, index) => (
        <Text key={index}>
          <Text color={theme.color.textFaint.hex}>
            {index === 0 ? " " : ", "}
            {part.verb}
          </Text>
          <Text bold color={theme.color.text.hex}>
            {" "}
            {part.target}
          </Text>
        </Text>
      ))}
      {duration === undefined ? null : (
        <Text color={theme.color.textFaint.hex}>
          {" "}
          {GLYPH.separator} {duration}
        </Text>
      )}
      <Text color={theme.color.textFaint.hex}>
        {"  "}
        {expanded ? "ctrl+t hide" : "ctrl+t show"}
      </Text>
    </Text>
  );
}

function CallRows({
  group,
  expanded,
}: {
  group: ToolGroup<ToolCallState>;
  expanded: boolean;
}): ReactNode {
  const theme = useTheme();
  const { columns } = useWindowSize();
  const { details, hidden } = groupDetails(group, {
    perCall: 2,
    total: MAX_GROUP_DETAIL_LINES,
  });

  return (
    <Box flexDirection="column">
      {expanded
        ? group.calls.map((call, index) => {
            const room = Math.max(16, columns - call.info.name.length - 10);
            return (
              <Box key={call.id} flexDirection="column">
                <Text>
                  {"  "}
                  {call.phase === "running" ? (
                    <Spinner active tone={callStatusTone(call)} />
                  ) : (
                    <Text color={toneColor(callStatusTone(call), theme).hex}>
                      {callStatusGlyph(call)}
                    </Text>
                  )}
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
          })
        : null}
      {expanded && hidden > 0 ? (
        <Text color={theme.color.textFaint.hex}>
          {"    "}
          {GLYPH.ellipsis} {hidden} more line{hidden === 1 ? "" : "s"}
        </Text>
      ) : null}
    </Box>
  );
}

function callDuration(calls: readonly ToolCallState[]): string | undefined {
  const finished = calls.map((call) => call.finishedAt);
  if (finished.some((value) => value === undefined)) return undefined;
  const start = Math.min(...calls.map((call) => call.startedAt));
  const end = Math.max(
    ...finished.filter((value): value is number => value !== undefined),
  );
  return formatDuration(end - start);
}
