import { Box, Text, useWindowSize } from "ink";
import type { ReactNode } from "react";
import {
  callStatusTone,
  GLYPH,
  groupDetails,
  groupHeadline,
  groupToolCalls,
  groupTone,
  MAX_GROUP_DETAIL_LINES,
  toneColor,
  toneRole,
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
      {groups.map((group, index) => (
        <GroupView
          key={`${group.kind}-${index}`}
          group={group}
          expanded={expanded}
          header={header}
        />
      ))}
    </Box>
  );
}

function GroupView<T extends ToolCallState>({
  group,
  expanded,
  header,
}: {
  group: ToolGroup<T>;
  expanded: boolean;
  header: boolean;
}): ReactNode {
  const detailGroup = group.spec.presentation === "detail";
  return (
    <Box flexDirection="column">
      {header ? <GroupHeader group={group} expanded={expanded} /> : null}
      {detailGroup || expanded ? (
        <CallRows group={group} expanded={expanded} />
      ) : null}
    </Box>
  );
}

function GroupHeader<T extends ToolCallState>({
  group,
  expanded,
}: {
  group: ToolGroup<T>;
  expanded: boolean;
}): ReactNode {
  const theme = useTheme();
  const { columns } = useWindowSize();
  const tone = groupTone(group);
  const failed = group.calls.some(
    (call) => call.phase === "failed" || call.phase === "denied",
  );
  const showHint = columns >= 48;
  const headlineWidth = Math.max(12, columns - 3 - (showHint ? 14 : 0));

  return (
    <Text>
      {group.running ? (
        <Spinner active tone={tone} />
      ) : failed ? (
        <Text color={toneColor("danger", theme).hex}>{GLYPH.failed}</Text>
      ) : null}
      <Text color={theme.color.text.hex}>
        {" " + groupHeadline(group, headlineWidth)}
      </Text>
      {showHint ? (
        <Text color={theme.color.textFaint.hex}>
          {"  "}
          {expanded ? "ctrl+t hide" : "ctrl+t show"}
        </Text>
      ) : null}
    </Text>
  );
}

function CallRows<T extends ToolCallState>({
  group,
  expanded,
}: {
  group: ToolGroup<T>;
  expanded: boolean;
}): ReactNode {
  const theme = useTheme();
  const { columns } = useWindowSize();
  const { details, hidden } = groupDetails(group, {
    perCall: expanded ? 4 : 1,
    total: MAX_GROUP_DETAIL_LINES,
  });

  return (
    <Box flexDirection="column">
      {group.calls.map((call, index) => {
        const room = Math.max(16, columns - call.info.name.length - 10);
        const summary =
          call.summary === "" && Object.keys(call.info.args).length === 0
            ? "{}"
            : call.summary;
        return (
          <Box key={call.id} flexDirection="column">
            <Text>
              {"  "}
              {call.phase === "running" ? (
                <Spinner active tone={callStatusTone(call)} />
              ) : call.phase === "failed" || call.phase === "denied" ? (
                <Text color={toneColor("danger", theme).hex}>
                  {GLYPH.failed}
                </Text>
              ) : null}
              <Text color={theme.color.text.hex}> {call.info.name}</Text>
              {summary === "" ? null : (
                <Text color={theme.color.textMuted.hex}>
                  {"  "}
                  {truncate(summary, room)}
                </Text>
              )}
            </Text>
            {(details[index]?.lines ?? []).map((line, lineIndex) => {
              const failed = line.tone === "danger";
              const detailRoom = failed
                ? Math.max(12, columns - 8)
                : Math.max(16, columns - 6);
              return (
                <Text
                  key={lineIndex}
                  color={theme.color[toneRole(line.tone)].hex}
                >
                  {"    "}
                  {failed ? `${GLYPH.failed} ` : ""}
                  {truncate(line.text, detailRoom)}
                </Text>
              );
            })}
          </Box>
        );
      })}
      {expanded && hidden > 0 ? (
        <Text color={theme.color.textFaint.hex}>
          {"    "}
          {GLYPH.ellipsis} {hidden} more line{hidden === 1 ? "" : "s"}
        </Text>
      ) : null}
    </Box>
  );
}
