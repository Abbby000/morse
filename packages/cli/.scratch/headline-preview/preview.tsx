import { Text, renderToString } from "ink";
import { DARK, GLYPH } from "@morse/ui";

const faint = DARK.color.textFaint.hex;
const white = DARK.color.text.hex;
const accent = DARK.color.accent.hex;

type Part = { verb: string; target: string };

const baseline: Part[] = [
  { verb: "Read", target: "3 files" },
  { verb: "Edited", target: "1 file" },
  { verb: "Wrote", target: "1 file" },
  { verb: "Ran", target: "2 commands" },
];

const namesOnly: Part[] = [
  { verb: "Read", target: "a.ts, b.ts, c.ts" },
  { verb: "Edited", target: "a.ts" },
  { verb: "Wrote", target: "src/new.ts" },
  { verb: "Ran", target: "ls, pwd" },
];

const firstPlusOverflow: Part[] = [
  { verb: "Read", target: "a.ts +2" },
  { verb: "Edited", target: "a.ts" },
  { verb: "Wrote", target: "src/new.ts" },
  { verb: "Ran", target: "ls +1" },
];

const countWithNames: Part[] = [
  { verb: "Read", target: "3 files (a.ts, b.ts, c.ts)" },
  { verb: "Edited", target: "1 file (a.ts)" },
  { verb: "Wrote", target: "1 file (src/new.ts)" },
  { verb: "Ran", target: "2 commands (ls, pwd)" },
];

function Headline({
  parts,
  hint = "ctrl+t show",
}: {
  parts: readonly Part[];
  hint?: string;
}) {
  return (
    <Text>
      <Text color={accent}>{GLYPH.tool}</Text>
      {parts.map((part, index) => (
        <Text key={index}>
          <Text color={faint}>{index === 0 ? " " : ", "}</Text>
          <Text color={faint}>{part.verb}</Text>
          <Text bold color={white}>
            {" " + part.target}
          </Text>
        </Text>
      ))}
      <Text color={faint}>{"  " + hint}</Text>
    </Text>
  );
}

const variants = [
  ["baseline", baseline],
  ["A names only", namesOnly],
  ["B first name + overflow", firstPlusOverflow],
  ["C count + names", countWithNames],
] as const;

for (const [label, parts] of variants) {
  const out = renderToString(<Headline parts={parts} />, { columns: 80 });
  console.log(`--- ${label}`);
  console.log(out.replace(/\x1b\[[0-9;]*m/g, "").trimEnd());
}

console.log("--- D names when closed, counts when open");
for (const [parts, hint] of [
  [firstPlusOverflow, "ctrl+t show"],
  [baseline, "ctrl+t hide"],
] as const) {
  const out = renderToString(<Headline parts={parts} hint={hint} />, {
    columns: 80,
  });
  console.log(out.replace(/\x1b\[[0-9;]*m/g, "").trimEnd());
}
