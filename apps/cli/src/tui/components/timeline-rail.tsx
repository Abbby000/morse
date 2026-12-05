import { Box, Text } from "ink";
import type { ReactNode } from "react";
import { computeRail, railWidth, tickText } from "@morse/ui/timeline";
import { useWindowSize } from "ink";
import { useTheme } from "../theme";

/**
 * The turn tick rail in the sidebar gutter. Geometry comes from
 * `computeRail`; this component only draws chevrons and ticks.
 */
export function TimelineRail({
  turns,
  atBottom,
}: {
  turns: number;
  atBottom: boolean;
}): ReactNode {
  const theme = useTheme();
  const { columns, rows } = useWindowSize();
  if (railWidth(true, columns, turns) === 0) return null;
  const active = turns > 0 ? turns - 1 : undefined;
  const rail = computeRail(rows, turns, { active, atBottom });
  if (rail === null) return null;
  const ticks: number[] = [];
  for (let turn = rail.start; turn < rail.end; turn += 1) ticks.push(turn);
  const chevronColor =
    rail.active === undefined
      ? theme.color.textFaint.hex
      : theme.color.textMuted.hex;
  return (
    <Box
      width={2}
      height={rows}
      flexDirection="column"
      justifyContent="center"
      flexShrink={0}
    >
      <Text color={chevronColor}>▲</Text>
      {ticks.map((turn) => (
        <Text
          key={turn}
          color={
            turn === rail.active
              ? theme.color.text.hex
              : theme.color.textFaint.hex
          }
        >
          {tickText(turn === rail.active)}
        </Text>
      ))}
      <Text color={chevronColor}>▼</Text>
    </Box>
  );
}
