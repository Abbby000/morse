import { renderToString } from "ink";
import { DARK } from "@morse/ui";
import { initialState, reduce } from "../../src/tui/state";
import { ThemeProvider } from "../../src/tui/theme";
import { TranscriptItemView } from "../../src/tui/components/transcript";
import type { AgentEvent } from "@morse/core";

function run(events: AgentEvent[]): string {
  const state = events.reduce(reduce, initialState({ model: "luna" }));
  return renderToString(
    <ThemeProvider theme={DARK}>
      {state.live.map((item) => (
        <TranscriptItemView key={item.id} item={item} reasoning={false} />
      ))}
    </ThemeProvider>,
    { columns: 80 },
  )
    .replace(/\x1b\[[0-9;]*m/g, "")
    .trim();
}

function pair(name: string, args: Record<string, unknown>): AgentEvent[] {
  const call = { name, args };
  return [
    { type: "tool_call", call },
    { type: "tool_result", call, result: { ok: true, output: "ok" } },
  ];
}

const readA = pair("read", { path: "a.ts" });
const readB = pair("read", { path: "b.ts" });
const editA = pair("edit", { path: "a.ts" });
const editB = pair("edit", { path: "b.ts" });
const writeA = pair("write", { path: "src/new.ts" });
const writeB = pair("write", { path: "src/next.ts" });
const bashLs = pair("bash", { command: "ls" });
const bashPwd = pair("bash", { command: "pwd" });

console.log("--- one each");
console.log(run([...readA, ...editA, ...writeA, ...bashLs]));
console.log("--- many of each");
console.log(
  run([
    ...readA,
    ...readB,
    ...editA,
    ...editB,
    ...writeA,
    ...writeB,
    ...bashLs,
    ...bashPwd,
  ]),
);
