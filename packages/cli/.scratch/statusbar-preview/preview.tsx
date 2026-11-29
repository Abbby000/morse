import { Box, Text, renderToString } from "ink";
import { DARK, displayPath, formatTokens, GLYPH } from "@morse/ui";

const c = DARK.color;
const path = displayPath(
  "C:/Users/martian_/Documents/morse_code",
  "C:/Users/martian_",
  28,
);
const hint = "enter to send · alt+enter newline";
const fields = [
  ["cwd", path, c.accent.hex],
  ["model", "luna", c.text.hex],
  ["ctx", "12%", c.success.hex],
  ["turns", "2", c.textMuted.hex],
  [
    "tokens",
    `${formatTokens(1234)} in / ${formatTokens(480)} out`,
    c.textMuted.hex,
  ],
] as const;

function Fields({ separator = " · " }: { separator?: string }) {
  return (
    <Text>
      {fields.map(([label, value, color], index) => (
        <Text key={label}>
          {index === 0 ? null : (
            <Text color={c.textFaint.hex}>{separator}</Text>
          )}
          <Text color={c.textFaint.hex}>{label} </Text>
          <Text color={color}>{value}</Text>
        </Text>
      ))}
    </Text>
  );
}

function PhaseLine() {
  return (
    <Box justifyContent="space-between">
      <Text>
        <Text color={c.success.hex}>{GLYPH.done}</Text>
        <Text color={c.textMuted.hex}> ready</Text>
      </Text>
      <Text color={c.textFaint.hex}>{hint}</Text>
    </Box>
  );
}

const variants = [
  [
    "A one row",
    <Box paddingX={1} justifyContent="space-between">
      <Text>
        <Text color={c.success.hex}>{GLYPH.done}</Text>
        <Text color={c.textMuted.hex}> ready </Text>
        <Fields />
      </Text>
      <Text color={c.textFaint.hex}>{hint}</Text>
    </Box>,
  ],
  [
    "B two rows",
    <Box flexDirection="column" paddingX={1}>
      <PhaseLine />
      <Fields />
    </Box>,
  ],
  [
    "C two rows, spaced columns",
    <Box flexDirection="column" paddingX={1}>
      <PhaseLine />
      <Box justifyContent="space-between">
        {fields.slice(0, 4).map(([label, value, color]) => (
          <Text key={label}>
            <Text color={c.textFaint.hex}>{label} </Text>
            <Text color={color}>{value}</Text>
          </Text>
        ))}
      </Box>
      <Text>
        <Text color={c.textFaint.hex}>tokens </Text>
        <Text color={c.textMuted.hex}>
          {formatTokens(1234)} in / {formatTokens(480)} out
        </Text>
      </Text>
    </Box>,
  ],
  [
    "D two rows, path capped, stats right",
    <Box flexDirection="column" paddingX={1}>
      <PhaseLine />
      <Box justifyContent="space-between">
        <Text>
          <Text color={c.textFaint.hex}>cwd </Text>
          <Text color={c.accent.hex}>{path.slice(0, 16)}…</Text>
          <Text color={c.textFaint.hex}> · model </Text>
          <Text color={c.text.hex}>luna</Text>
          <Text color={c.textFaint.hex}> · ctx </Text>
          <Text color={c.success.hex}>12%</Text>
        </Text>
        <Text>
          <Text color={c.textMuted.hex}>2 turns</Text>
          <Text color={c.textFaint.hex}> · </Text>
          <Text color={c.textMuted.hex}>1.2k in / 480 out</Text>
        </Text>
      </Box>
    </Box>,
  ],
  [
    "E three rows, labeled groups",
    <Box flexDirection="column" paddingX={1}>
      <PhaseLine />
      <Text>
        <Text color={c.textFaint.hex}>cwd </Text>
        <Text color={c.accent.hex}>{path}</Text>
      </Text>
      <Box justifyContent="space-between">
        <Text>
          <Text color={c.textFaint.hex}>model </Text>
          <Text color={c.text.hex}>luna</Text>
          <Text color={c.textFaint.hex}> · ctx </Text>
          <Text color={c.success.hex}>12%</Text>
        </Text>
        <Text color={c.textMuted.hex}>2 turns · 1.2k in / 480 out</Text>
      </Box>
    </Box>,
  ],
  [
    "F two rows, full path left, rest right",
    <Box flexDirection="column" paddingX={1}>
      <PhaseLine />
      <Box justifyContent="space-between">
        <Text>
          <Text color={c.textFaint.hex}>cwd </Text>
          <Text color={c.accent.hex}>{path}</Text>
        </Text>
        <Text>
          <Text color={c.textFaint.hex}>model </Text>
          <Text color={c.text.hex}>luna</Text>
          <Text color={c.textFaint.hex}> · ctx </Text>
          <Text color={c.success.hex}>12%</Text>
          <Text color={c.textFaint.hex}> · </Text>
          <Text color={c.textMuted.hex}>2 turns</Text>
          <Text color={c.textFaint.hex}> · </Text>
          <Text color={c.textMuted.hex}>1.2k in / 480 out</Text>
        </Text>
      </Box>
    </Box>,
  ],
] as const;

for (const [label, node] of variants) {
  const out = renderToString(node, { columns: 80 });
  console.log(`--- ${label}`);
  console.log(out.replace(/\x1b\[[0-9;]*m/g, "").trimEnd());
}
