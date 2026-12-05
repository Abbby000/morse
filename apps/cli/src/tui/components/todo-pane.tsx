import { Box, Text } from "ink";
import type { ReactNode } from "react";
import {
  todoEmptyMessage,
  todoPaneHeight,
  visibleTodos,
  type TodoItem,
  type TodoStatus,
} from "@morse/ui/todo";
import { useTheme } from "../theme";

const ICON: Record<TodoStatus, string> = {
  pending: "○",
  in_progress: "▶",
  completed: "√",
  cancelled: "×",
};

/** The plan pane. Pure model comes from `@morse/ui/todo`; this only draws. */
export function TodoPane({
  items,
  showDone = true,
  viewHeight = 40,
  hidden = false,
}: {
  items: readonly TodoItem[];
  showDone?: boolean;
  viewHeight?: number;
  hidden?: boolean;
}): ReactNode {
  const theme = useTheme();
  const visible = visibleTodos(items, showDone);
  const height = todoPaneHeight(visible.length, viewHeight, hidden);
  if (height === 0) return null;
  const empty = todoEmptyMessage(items, showDone);
  if (empty !== null) {
    return (
      <Box flexDirection="column">
        <Text color={theme.color.textMuted.hex}>{empty}</Text>
      </Box>
    );
  }
  return (
    <Box flexDirection="column">
      {visible.slice(0, height).map((item, index) => {
        const iconColor =
          item.status === "in_progress"
            ? theme.color.warning.hex
            : item.status === "completed"
              ? theme.color.success.hex
              : item.status === "cancelled"
                ? theme.color.danger.hex
                : theme.color.text.hex;
        const textColor =
          item.status === "completed" || item.status === "cancelled"
            ? theme.color.textMuted.hex
            : theme.color.text.hex;
        return (
          <Text key={index}>
            <Text color={iconColor}>{`${ICON[item.status]} `}</Text>
            <Text
              color={textColor}
              bold={item.status === "in_progress"}
              strikethrough={item.status === "cancelled"}
            >
              {item.text}
            </Text>
          </Text>
        );
      })}
    </Box>
  );
}
