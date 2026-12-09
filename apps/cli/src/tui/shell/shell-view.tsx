import { resolveTheme, type Theme, type ThemeMode } from "@morse/ui/theme";
import stringWidth from "string-width";
import { Box, useApp, useWindowSize } from "ink";
import { ContentWidthProvider } from "../terminal/content-width";
import { logoRows } from "../logo";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createApprovalCoordinator } from "../approval";
import { hintFor, initialState } from "../state/state";
import { ThemeProvider } from "../theme";
import type { AppState } from "../types";
import {
  transcriptWindowFor,
  type ShellTranscriptWindow,
} from "../terminal/transcript-window";
import { currentBranch } from "../env";
import { slashMenu } from "../input/slash";
import { ApprovalView } from "../components/approval";
import { ConnectOverlayView } from "../components/connect";
import { Header, StatusBar } from "../components/chrome";
import { Composer } from "../components/composer";
import { RunStatus } from "../components/phase";
import { TimelineRail } from "../components/timeline-rail";
import {
  runSummaryText,
  RunSummaryLine,
  TranscriptItemView,
} from "../components/transcript";
import type { InkTuiOptions } from "./bootstrap";
import { useRun } from "./use-run";
import { useConnectCommands } from "./use-connect-commands";
import { useEffects } from "./use-effects";
import { useTerminalInput } from "./terminal-input";
import {
  formatCrash,
  installCrashHandlers,
  installTerminationSignals,
  terminateTui,
} from "./signals";
import { SIDEBAR_GAP, sidebarWidth } from "../terminal/sidebar-width";

export function MorseTui({
  options,
  theme,
}: {
  options: InkTuiOptions;
  theme: Theme;
}): ReactNode {
  const { exit } = useApp();
  const { columns, rows } = useWindowSize();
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
  const transcriptWindow = transcriptWindowFor(state, rows, columns);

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

  const initialPrompt = options.initialPrompt;
  const launchedInitial = useRef(false);
  useEffect(() => {
    if (initialPrompt === undefined || launchedInitial.current) return;
    launchedInitial.current = true;
    void run(initialPrompt);
  }, [initialPrompt, run]);

  useEffect(() => {
    const stopSignals = installTerminationSignals(process, () =>
      terminateTui(abort, exit),
    );
    const stopCrash = installCrashHandlers(process, (error) => {
      process.stderr.write(`${formatCrash(error)}\n`);
      process.exitCode = 1;
      terminateTui(abort, exit);
    });
    return () => {
      stopSignals();
      stopCrash();
    };
  }, [exit]);

  return (
    <ShellView
      state={state}
      theme={activeTheme}
      columns={columns}
      rows={rows}
      menu={menu}
      transcriptWindow={transcriptWindow}
    />
  );
}

type ShellViewProps = {
  readonly state: AppState;
  readonly theme: Theme;
  readonly columns: number;
  readonly rows: number;
  readonly menu: ReturnType<typeof slashMenu>;
  readonly transcriptWindow: ShellTranscriptWindow;
};

function ShellView({
  state,
  theme,
  columns,
  rows,
  menu,
  transcriptWindow,
}: ShellViewProps): ReactNode {
  const branch = useMemo(
    () => currentBranch(state.session.cwd) ?? undefined,
    [state.session.cwd],
  );
  const stickWidth = sidebarWidth(columns);
  const sidebarGap = SIDEBAR_GAP;
  const contentWidth = Math.max(1, columns - stickWidth - sidebarGap);
  const summary = [...state.settled]
    .reverse()
    .find((item) => item.kind === "run_summary");
  const summaryWidth =
    summary?.kind === "run_summary" ? stringWidth(runSummaryText(summary)) : 0;
  const overlayOpen = state.approval !== null || state.connect !== null;
  const runStatus = (
    <RunStatus
      phase={state.run.phase}
      startedAt={state.run.startedAt}
      usage={state.run.usage}
      durationMs={state.run.durationMs}
    />
  );
  return (
    <ThemeProvider theme={theme}>
      <Box
        flexDirection="row"
        height={rows}
        backgroundColor={theme.color.background.hex}
      >
        <Box
          width={stickWidth}
          height={rows}
          flexShrink={0}
          justifyContent="flex-end"
          backgroundColor={theme.color.surface.hex}
        >
          <TimelineRail
            turns={state.run.turns}
            atBottom={state.viewport.offset === 0}
          />
        </Box>
        <ContentWidthProvider columns={contentWidth}>
          <Box
            width={contentWidth}
            height={rows}
            marginLeft={sidebarGap}
            flexDirection="column"
            paddingX={2}
            paddingBottom={1}
            backgroundColor={theme.color.background.hex}
          >
            {overlayOpen ? (
              <Box
                flexDirection="column"
                flexGrow={1}
                minHeight={0}
                overflow="hidden"
              >
                <Header hint={hintFor(state)} />
                {state.approval === null ? null : (
                  <ApprovalView approval={state.approval} />
                )}
                {state.connect === null ? null : (
                  <ConnectOverlayView
                    state={state}
                    availableRows={rows - logoRows(columns, rows).length - 2}
                  />
                )}
                {state.approval === null ? null : runStatus}
              </Box>
            ) : (
              <>
                <Box
                  flexDirection="column"
                  flexGrow={1}
                  minHeight={0}
                  overflow="hidden"
                >
                  {transcriptWindow.showHeader ? (
                    <Header hint={hintFor(state)} />
                  ) : null}
                  {transcriptWindow.items.map((item) => (
                    <TranscriptItemView
                      key={item.id}
                      item={item}
                      reasoning={state.ui.showReasoning}
                    />
                  ))}
                  {runStatus}
                </Box>
                <Box flexShrink={0}>
                  <Composer state={state.composer} menu={menu} />
                </Box>
                <Box flexShrink={0} justifyContent="space-between">
                  <StatusBar
                    cwd={state.session.cwd}
                    model={state.session.model}
                    effort={state.session.effort}
                    branch={branch}
                    contextPercent={state.run.contextPercent}
                    contextTokens={
                      state.run.usage.inputTokens + state.run.usage.outputTokens
                    }
                    contextTotal={
                      state.catalog.models.find(
                        (m) =>
                          m.displayName === state.session.model ||
                          m.ref === state.session.model,
                      )?.contextWindow
                    }
                    reservedWidth={summaryWidth > 0 ? summaryWidth + 2 : 0}
                  />
                  {summary?.kind === "run_summary" ? (
                    <RunSummaryLine item={summary} />
                  ) : null}
                </Box>
              </>
            )}
          </Box>
        </ContentWidthProvider>
      </Box>
    </ThemeProvider>
  );
}
