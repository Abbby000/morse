import { resolveTheme, type Theme, type ThemeMode } from "@morse/ui/theme";
import { Box, useApp, useWindowSize } from "ink";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createApprovalCoordinator } from "../approval";
import { hintFor, initialState } from "../state";
import { ThemeProvider } from "../theme";
import type { AppState, TranscriptItem } from "../types";
import { transcriptWindowFor } from "../transcript-window";
import type { TranscriptWindow } from "../viewport";
import { slashMenu } from "../input/slash";
import { ApprovalView } from "../components/approval";
import { ConnectOverlayView } from "../components/connect";
import { Header, StatusBar } from "../components/chrome";
import { Composer } from "../components/composer";
import { RunStatus } from "../components/phase";
import { RunSummaryLine, TranscriptItemView } from "../components/transcript";
import type { InkTuiOptions } from "./bootstrap";
import { useRun } from "./use-run";
import { useConnectCommands } from "./use-connect-commands";
import { useEffects } from "./use-effects";
import { useTerminalInput } from "./terminal-input";
import { installTerminationSignals, terminateTui } from "./signals";

export function MorseTui({
  options,
  theme,
}: {
  options: InkTuiOptions;
  theme: Theme;
}): ReactNode {
  const { exit } = useApp();
  const { rows } = useWindowSize();
  const [state, setState] = useState<AppState>(() => initialState(options));
  const menu = slashMenu(state);
  useEffect(() => {
    options.onSessionChange?.(state.session);
  }, [options.onSessionChange, state.session]);
  const [themeOverride, setThemeOverride] = useState<
    ThemeMode | "auto" | undefined
  >(undefined);
  const abort = useRef<AbortController | null>(null);
  const approvalGate = useMemo(
    () =>
      createApprovalCoordinator({
        allowedPatterns: options.approvalPatterns ?? new Set<string>(),
      }),
    [options.approvalPatterns],
  );
  const activeTheme =
    themeOverride === undefined
      ? theme
      : resolveTheme(themeOverride, { colorFgBg: process.env["COLORFGBG"] });
  const transcriptWindow = transcriptWindowFor(state, rows);

  const run = useRun(options, setState, approvalGate, abort);
  const connect = useConnectCommands(options, setState);
  useEffects({
    options,
    setState,
    abort,
    approvalGate,
    setThemeOverride,
    exit,
    run,
    connect,
    effects: state.effects,
  });
  useTerminalInput(setState);

  useEffect(
    () => installTerminationSignals(process, () => terminateTui(abort, exit)),
    [exit],
  );

  return (
    <ShellView
      state={state}
      theme={activeTheme}
      rows={rows}
      menu={menu}
      transcriptWindow={transcriptWindow}
    />
  );
}

type ShellViewProps = {
  readonly state: AppState;
  readonly theme: Theme;
  readonly rows: number;
  readonly menu: ReturnType<typeof slashMenu>;
  readonly transcriptWindow: TranscriptWindow<TranscriptItem>;
};

function ShellView({
  state,
  theme,
  rows,
  menu,
  transcriptWindow,
}: ShellViewProps): ReactNode {
  return (
    <ThemeProvider theme={theme}>
      <Box
        flexDirection="column"
        height={rows}
        paddingX={2}
        backgroundColor={theme.color.background.hex}
      >
        <Header hint={hintFor(state)} />
        <Box
          flexDirection="column"
          flexGrow={1}
          minHeight={0}
          overflow="hidden"
        >
          {transcriptWindow.items.map((item) => (
            <TranscriptItemView
              key={item.id}
              item={item}
              reasoning={state.ui.showReasoning}
            />
          ))}
          <RunStatus
            phase={state.run.phase}
            startedAt={state.run.startedAt}
            usage={state.run.usage}
            durationMs={state.run.durationMs}
          />
        </Box>
        {state.approval === null ? null : (
          <ApprovalView approval={state.approval} />
        )}
        <ConnectOverlayView state={state} />
        <Box flexShrink={0}>
          <Composer state={state.composer} menu={menu} />
        </Box>
        <Box paddingX={1} flexShrink={0} justifyContent="space-between">
          <StatusBar
            cwd={state.session.cwd}
            model={state.session.model}
            effort={state.session.effort}
            contextPercent={state.run.contextPercent}
            contextTokens={
              state.run.usage.inputTokens + state.run.usage.outputTokens
            }
          />
          {(() => {
            const last = [...state.settled]
              .reverse()
              .find((item) => item.kind === "run_summary");
            return last?.kind === "run_summary" ? (
              <RunSummaryLine item={last} />
            ) : null;
          })()}
        </Box>
      </Box>
    </ThemeProvider>
  );
}
