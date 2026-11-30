import { Box, Text } from "ink";
import { truncate } from "@morse/ui";
import { useTheme } from "../theme";

export function DiffRow({
  oldText,
  newText,
  columns,
}: {
  oldText: string;
  newText: string;
  columns: number;
}) {
  const theme = useTheme();
  const half = Math.max(12, Math.floor((columns - 6) / 2));
  return (
    <Box flexDirection="row">
      <Box
        width={half}
        backgroundColor={theme.color.danger.hex}
        marginRight={1}
      >
        <Text color={theme.color.background.hex}>
          {truncate(oldText, half)}
        </Text>
      </Box>
      <Box width={half} backgroundColor={theme.color.success.hex}>
        <Text color={theme.color.background.hex}>
          {truncate(newText, half)}
        </Text>
      </Box>
    </Box>
  );
}
