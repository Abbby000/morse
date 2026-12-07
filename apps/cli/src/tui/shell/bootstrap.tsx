import type { Agent, AgentEvent, ApprovalRequest } from "@morse/core";
import { render } from "ink";
import { resolveTheme } from "@morse/ui/theme";
import type { ConnectBridge } from "../../connect/bridge";
import { formatRenderSummary, summarizeRenderTimes } from "../state/debug";
import {
  debugRenderEnabled,
  supportsKittyKeyboard,
  supportsSynchronizedOutput,
  themeFromEnv,
} from "../env";
import type { TuiConfig } from "../state/state";
import { withoutSynchronizedOutput } from "../terminal/terminal";
import type { SessionMeta } from "../types";
import { MorseTui } from "./shell-view";

type Recorder = ((event: AgentEvent) => void) | null | undefined;

export type InkTuiOptions = TuiConfig & {
  readonly agent: Agent;
  /** A prompt from the command line, submitted once when the shell mounts. */
  readonly initialPrompt?: string;
  readonly recorder?: Recorder;
  readonly approvalBridge?: {
    request?: (request: ApprovalRequest) => Promise<boolean>;
  };
  readonly approvalPatterns?: Set<string>;
  readonly connect?: ConnectBridge;
  readonly onConnectChange?: () => void | Promise<void>;
  readonly onSessionChange?: (session: SessionMeta) => void;
  readonly alternateScreen?: boolean | undefined;
};

export function startInkTui(options: InkTuiOptions): Promise<void> {
  const theme = resolveTheme(options.theme ?? themeFromEnv(), {
    colorFgBg: process.env["COLORFGBG"],
  });
  const stdout = supportsSynchronizedOutput()
    ? process.stdout
    : withoutSynchronizedOutput(process.stdout);
  const debugRender = debugRenderEnabled();
  const renderTimes: number[] = [];
  return render(<MorseTui options={options} theme={theme} />, {
    stdout,
    exitOnCtrlC: false,
    alternateScreen: options.alternateScreen ?? true,
    incrementalRendering: true,
    maxFps: 120,
    kittyKeyboard: supportsKittyKeyboard()
      ? { mode: "enabled", flags: ["disambiguateEscapeCodes"] }
      : undefined,
    onRender: debugRender
      ? (metrics) => {
          renderTimes.push(metrics.renderTime);
        }
      : undefined,
  })
    .waitUntilExit()
    .then(() => {
      if (debugRender) {
        process.stderr.write(
          formatRenderSummary(summarizeRenderTimes(renderTimes)),
        );
      }
    });
}
