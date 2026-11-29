import { renderToString } from "ink";
import { DARK } from "@morse/ui";
import { ThemeProvider } from "../../src/tui/theme";
import { SessionBar } from "../../src/tui/components/chrome";

for (const columns of [60, 80, 100]) {
  const out = renderToString(
    <ThemeProvider theme={DARK}>
      <SessionBar
        cwd="C:/Users/martian_/Documents/morse_code"
        model="luna"
        contextPercent={12}
        turns={2}
        usage={{ inputTokens: 1234, outputTokens: 480 }}
      />
    </ThemeProvider>,
    { columns },
  );
  console.log(`--- ${columns}`);
  console.log(out.replace(/\x1b\[[0-9;]*m/g, "").trimEnd());
}
