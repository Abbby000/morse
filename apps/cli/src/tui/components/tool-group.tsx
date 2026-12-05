import { Box, Text } from "ink";
import type { ReactNode } from "react";
import {
  classifyTool,
  GLYPH,
  groupToolCalls,
  truncate,
  verbGroupHeader,
  type ToolGroup,
} from "@morse/ui";
import { useContentWidth } from "../terminal/content-width";
import { useTheme } from "../theme";
import type { ToolCallState } from "../types";
import { ToolCallView } from "./tool-call-view";

export function ToolGroupView({
  calls,
  header = true,
  expanded = true,
}: {
  calls: readonly ToolCallState[];
  header?: boolean;
  expanded?: boolean;
}): ReactNode {
  void expanded;
  const groups = groupToolCalls(calls);
  const reads = calls.filter((call) => call.info.name === "read");
  const singleRead = reads.length === 1 ? reads[0] : undefined;
  const quietCalls = calls.filter(
    (call) =>
      classifyTool(call.info.name).presentation === "quiet" &&
      call !== singleRead,
  );
  const detailGroups = groups.filter(
    (group) => group.spec.presentation === "detail",
  );

  return (
    <Box flexDirection="column" paddingX={1}>
      {header ? <QuietHeadline calls={quietCalls} /> : null}
      {singleRead === undefined ? null : <ToolCallView call={singleRead} />}
      {detailGroups.map((group, index) => (
        <GroupView key={`${group.kind}-${index}`} group={group} />
      ))}
    </Box>
  );
}

function QuietHeadline({
  calls,
}: {
  calls: readonly ToolCallState[];
}): ReactNode {
  const theme = useTheme();
  const columns = useContentWidth();
  const header = verbGroupHeader(calls);
  if (header.segments.length === 0) return null;
  const body = header.segments
    .map((part) => `${part.verb} ${part.count} ${part.noun}`)
    .join(", ");
  const diamondColor =
    header.failed > 0
      ? theme.color.danger.hex
      : header.running
        ? theme.color.accent.hex
        : theme.color.textFaint.hex;
  const width = Math.max(12, columns - 3);
  const shown = truncate(body, width);

  return (
    <Text color={theme.color.textMuted.hex}>
      <Text color={diamondColor}>{`${GLYPH.groupDiamond} `}</Text>
      {shown}
      {header.failed > 0 ? (
        <Text color={theme.color.danger.hex}>
          {` · ${header.failed} failed`}
        </Text>
      ) : null}
    </Text>
  );
}

function GroupView<T extends ToolCallState>({
  group,
}: {
  group: ToolGroup<T>;
}): ReactNode {
  return (
    <Box flexDirection="column">
      {group.calls.map((call) => (
        <ToolCallView key={call.id} call={call} />
      ))}
    </Box>
  );
}
