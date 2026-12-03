import { Box, Text } from "ink";
import type { ReactNode } from "react";
import {
  classifyTool,
  GLYPH,
  groupToolCalls,
  toolRunHeadlineParts,
  truncate,
  type ToolGroup,
} from "@morse/ui";
import { useContentWidth } from "../content-width";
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
  const parts = toolRunHeadlineParts(calls);
  if (parts.length === 0) return null;
  const text = parts.map((part) => `${part.verb} ${part.target}`).join(", ");
  const failed = calls.some(
    (call) => call.phase === "failed" || call.phase === "denied",
  );

  return (
    <Text color={theme.color.textMuted.hex}>
      {failed ? `${GLYPH.failed} ` : ""}
      {truncate(text, Math.max(12, columns - 3))}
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
