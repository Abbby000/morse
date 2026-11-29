import { PassThrough } from "node:stream";
import { Box, render } from "ink";
import { DARK } from "@morse/ui";
import { ThemeProvider } from "../../src/tui/theme";
import { StatusBar } from "../../src/tui/components/chrome";
import { Composer } from "../../src/tui/components/composer";

const stdout = new PassThrough();
const stdin = new PassThrough();
Object.assign(stdout, { isTTY: true, columns: 60, rows: 24 });
Object.assign(stdin, {
  isTTY: true,
  setRawMode: () => stdin,
  ref: () => stdin,
  unref: () => stdin,
});
let last = "";
stdout.on("data", (chunk: Buffer | string) => {
  last += chunk.toString();
});
const stderr = new PassThrough();
stderr.on("data", (chunk: Buffer | string) => {
  console.log("STDERR", JSON.stringify(chunk.toString()));
});
const instance = render(
  <ThemeProvider theme={DARK}>
    <Box flexDirection="column">
      <Composer
        state={{
          text: "a draft that is still being written while the model thinks",
          cursor: 61,
          placeholder: "Type a message…",
          locked: false,
        }}
        phase="thinking"
        startedAt={Date.now() - 3000}
      />
      <StatusBar
        hint="alt+enter newline · enter send · /help"
        cwd="C:/Users/martian_/Documents/morse_code"
        model="luna"
        contextPercent={12}
      />
    </Box>
  </ThemeProvider>,
  {
    stdin,
    stdout,
    stderr,
    interactive: true,
    exitOnCtrlC: false,
    patchConsole: false,
    maxFps: 120,
  },
);
await new Promise((resolve) => setTimeout(resolve, 50));
await instance.waitUntilRenderFlush();
console.log(last.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "").trimEnd());
instance.unmount();
await instance.waitUntilExit();
