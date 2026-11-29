import type { Agent, AgentEvent, ApprovalRequest } from "@morse/core";
import { MorseError } from "@morse/core";
import {
  Box,
  render,
  Text,
  useApp,
  useInput,
  usePaste,
  useWindowSize,
} from "ink";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  formatTokens,
  resolveTheme,
  THEMES,
  type Theme,
  type ThemeMode,
} from "@morse/ui";
import type {
  ConnectBridge,
  ConnectProviderView,
  ConnectView,
} from "../connect";
import {
  CONNECT_HELP,
  formatConnectKeys,
  formatConnectModels,
  formatConnectProviders,
  formatConnectStatus,
  modelListForProvider,
  parseConnectCommand,
} from "../connect-command";
import { commandPattern } from "../approve";
import {
  debugRenderEnabled,
  supportsKittyKeyboard,
  supportsSynchronizedOutput,
  themeFromEnv,
} from "./env";
import { formatRenderSummary, summarizeRenderTimes } from "./debug";
import { withoutSynchronizedOutput } from "./terminal";
import {
  closeConnect,
  hintFor,
  initialState,
  notice,
  openConnect,
  reduce,
  setConnectBusy,
  setConnectMessage,
  setSessionSelection,
  statusLine,
  type TuiConfig,
} from "./state";
import { ThemeProvider } from "./theme";
import type { AppState, Effect } from "./types";
import {
  transcriptCapacity,
  transcriptLines,
  windowTranscript,
} from "./viewport";
import { beginRun, finishRun, handleInput } from "./input";
import { toInputEvent } from "./input/keys";
import { slashMenu } from "./input/slash";
import { ApprovalView } from "./components/approval";
import { ConnectOverlayView } from "./components/connect";
import { Header, StatusBar } from "./components/chrome";
import { Composer } from "./components/composer";

import { RunStatus } from "./components/phase";
import { RunSummaryLine, TranscriptItemView } from "./components/transcript";

type Recorder = ((event: AgentEvent) => void) | null | undefined;

export type InkTuiOptions = TuiConfig & {
  readonly agent: Agent;
  readonly recorder?: Recorder;
  readonly approvalBridge?: {
    request?: (request: ApprovalRequest) => Promise<boolean>;
  };
  readonly connect?: ConnectBridge;
  readonly onConnectChange?: () => void | Promise<void>;
  readonly onCommand?: (text: string) => void | Promise<void>;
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

function applyConnectSelection(
  state: AppState,
  view: ConnectView,
  config: TuiConfig,
): AppState {
  return setSessionSelection(state, {
    model:
      view.backend === "connect"
        ? (view.activeModelLabel ?? view.activeModelRef ?? "connect")
        : config.model,
    effort: view.effort ?? config.effort ?? null,
  });
}

function connectErrorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

export function MorseTui({
  options,
  theme,
}: {
  options: InkTuiOptions;
  theme: Theme;
}): ReactNode {
  const { exit } = useApp();
  const { rows, columns } = useWindowSize();
  const [state, setState] = useState<AppState>(() => initialState(options));
  const menu = slashMenu(state);
  const [themeOverride, setThemeOverride] = useState<
    ThemeMode | "auto" | undefined
  >(undefined);
  const stateRef = useRef(state);
  stateRef.current = state;
  const abort = useRef<AbortController | null>(null);
  const remembered = useRef(new Set<string>());
  const approvalResolve = useRef<((allow: boolean) => void) | null>(null);
  const activeTheme =
    themeOverride === undefined
      ? theme
      : resolveTheme(themeOverride, { colorFgBg: process.env["COLORFGBG"] });
  const transcriptWindow = windowTranscript(
    state.settled.filter((item) => item.kind !== "run_summary"),
    transcriptLines,
    transcriptCapacity(rows),
    state.viewport.offset,
  );

  const run = useCallback(
    async (prompt: string) => {
      const submitted = prompt.trim();
      if (submitted === "" || abort.current !== null) return;
      const controller = new AbortController();
      abort.current = controller;
      let cancelled = false;
      setState((current) => beginRun(current, submitted));
      try {
        await options.agent.run(submitted, {
          signal: controller.signal,
          onEvent: (event) => {
            options.recorder?.(event);
            setState((current) => reduce(current, event));
          },
        });
      } catch (error) {
        cancelled = error instanceof MorseError && error.kind === "cancelled";
        const text = cancelled
          ? "Interrupted"
          : error instanceof Error
            ? error.message
            : String(error);
        setState((current) => {
          const next = notice(current, text, cancelled ? "warn" : "error");
          return cancelled
            ? { ...next, run: { ...next.run, phase: "cancelled" } }
            : next;
        });
      } finally {
        abort.current = null;
        setState((current) => finishRun(current, cancelled));
      }
    },
    [options],
  );

  const askApproval = useCallback(
    (request: ApprovalRequest) =>
      new Promise<boolean>((resolve) => {
        const pattern = commandPattern(request.command);
        if (pattern !== "" && remembered.current.has(pattern)) {
          resolve(true);
          return;
        }
        approvalResolve.current = resolve;
        setState((current) => ({
          ...current,
          approval: {
            id: id(),
            request,
            selected: 0,
            choices: ["allow_once", "allow_session", "deny"],
          },
          composer: { ...current.composer, locked: true },
          run: { ...current.run, phase: "awaiting_approval" },
        }));
      }),
    [],
  );

  useEffect(() => {
    const bridge = options.approvalBridge;
    if (bridge === undefined) return;
    bridge.request = askApproval;
    return () => {
      bridge.request = undefined;
    };
  }, [options.approvalBridge, askApproval]);

  const reportConnectError = useCallback((cause: unknown) => {
    const message = connectErrorText(cause);
    setState((current) =>
      current.connect === null
        ? statusLine(current, message)
        : setConnectMessage(current, message),
    );
  }, []);

  const addKeyAndPickModel = useCallback(
    async (
      bridge: ConnectBridge,
      providerId: string,
      secret: string,
      label: string | undefined,
      providers: readonly ConnectProviderView[],
    ) => {
      setState((current) => setConnectBusy(current, true));
      try {
        const view = await bridge.addKey({
          provider: providerId,
          secret,
          label,
        });
        await options.onConnectChange?.();
        const models = modelListForProvider(view, providerId);
        setState((current) => {
          const next = applyConnectSelection(
            closeConnect(current),
            view,
            options,
          );
          if (models.length === 0) {
            return statusLine(
              next,
              `${providerId} key saved · no models returned`,
            );
          }
          return openConnect(
            next,
            { kind: "model", providerId, models, selected: 0 },
            providers,
            view,
          );
        });
      } catch (cause) {
        reportConnectError(cause);
      }
    },
    [options, reportConnectError],
  );

  const mutateConnect = useCallback(
    async (
      work: (bridge: ConnectBridge) => Promise<ConnectView>,
      describe: (view: ConnectView) => string,
    ) => {
      const bridge = options.connect;
      if (bridge === undefined) {
        setState((current) =>
          statusLine(current, "/connect needs a provider bridge in this host"),
        );
        return;
      }
      setState((current) => setConnectBusy(current, true));
      try {
        const view = await work(bridge);
        await options.onConnectChange?.();
        setState((current) =>
          statusLine(
            applyConnectSelection(closeConnect(current), view, options),
            describe(view),
          ),
        );
      } catch (cause) {
        reportConnectError(cause);
      }
    },
    [options, reportConnectError],
  );

  const runConnectCommand = useCallback(
    async (text: string) => {
      const bridge = options.connect;
      if (bridge === undefined) {
        setState((current) =>
          statusLine(current, "/connect needs a provider bridge in this host"),
        );
        return;
      }
      const command = parseConnectCommand(text);
      switch (command.kind) {
        case "error":
          setState((current) => statusLine(current, command.message));
          return;
        case "login": {
          const bridge = options.connect;
          if (bridge === undefined) {
            setState((current) =>
              statusLine(
                current,
                "/connect login needs a provider bridge in this host",
              ),
            );
            return;
          }
          if (command.secret === undefined || command.secret === "") {
            setState((current) =>
              statusLine(current, "enter an API key to log in with"),
            );
            return;
          }
          await bridge.loginChatGpt(command.secret).then(
            () => {
              void options.onConnectChange?.();
              setState((current) =>
                statusLine(current, "ChatGPT account added"),
              );
            },
            (cause: unknown) => reportConnectError(cause),
          );
          return;
        }
        case "help":
          setState((current) => statusLine(current, CONNECT_HELP));
          return;
        case "open": {
          const view = await bridge.view().catch((cause: unknown) => {
            reportConnectError(cause);
            return null;
          });
          if (view === null) return;
          const providers = bridge.providers();
          if (command.provider === undefined) {
            setState((current) =>
              openConnect(
                current,
                { kind: "provider", selected: 0 },
                providers,
                view,
              ),
            );
            return;
          }
          const resolved = bridge.resolveProvider(command.provider);
          if (resolved === undefined) {
            setState((current) =>
              statusLine(current, `unknown provider "${command.provider}"`),
            );
            return;
          }
          if (command.secret === undefined || command.secret.trim() === "") {
            setState((current) =>
              openConnect(
                current,
                { kind: "secret", providerId: resolved.id, value: "" },
                providers,
                view,
              ),
            );
            return;
          }
          await addKeyAndPickModel(
            bridge,
            resolved.id,
            command.secret,
            command.label,
            providers,
          );
          return;
        }
        case "status":
        case "keys":
        case "models": {
          const view = await bridge.view().catch((cause: unknown) => {
            reportConnectError(cause);
            return null;
          });
          if (view === null) return;
          const text =
            command.kind === "status"
              ? formatConnectStatus(view)
              : command.kind === "keys"
                ? formatConnectKeys(view)
                : formatConnectModels(
                    view,
                    command.provider === undefined
                      ? undefined
                      : (bridge.resolveProvider(command.provider)?.id ??
                          command.provider),
                  );
          setState((current) =>
            statusLine(applyConnectSelection(current, view, options), text),
          );
          return;
        }
        case "providers":
          setState((current) =>
            statusLine(current, formatConnectProviders(bridge.providers())),
          );
          return;
        case "selectKey":
          await mutateConnect(
            (active) => active.selectKey(command.id),
            () => `selected key ${command.id}`,
          );
          return;
        case "removeKey":
          await mutateConnect(
            (active) => active.removeKey(command.id),
            () => `removed key ${command.id}`,
          );
          return;
        case "refresh": {
          const provider =
            command.provider === undefined
              ? undefined
              : (bridge.resolveProvider(command.provider)?.id ??
                command.provider);
          await mutateConnect(
            (active) => active.refresh(provider),
            () =>
              `refreshed models${provider === undefined ? "" : ` for ${provider}`}`,
          );
          return;
        }
        case "use": {
          if (command.ref === "codex") {
            await mutateConnect(
              (active) => active.useCodex(),
              () => "using codex",
            );
          } else {
            await mutateConnect(
              (active) => active.use(command.ref),
              () => `using ${command.ref}`,
            );
          }
          return;
        }
        case "effort":
          await mutateConnect(
            (active) => active.setEffort(command.effort),
            (view) => `effort ${view.effort ?? "default"}`,
          );
          return;
        case "export": {
          const bridge = options.connect;
          if (bridge === undefined) {
            setState((current) =>
              statusLine(
                current,
                "/connect export needs a provider bridge in this host",
              ),
            );
            return;
          }
          await bridge.exportCredentialRef(command.id).then(
            (ref) => {
              setState((current) =>
                statusLine(current, `credential ref ${JSON.stringify(ref)}`),
              );
            },
            (cause: unknown) => reportConnectError(cause),
          );
          return;
        }
        case "import": {
          let parsed: unknown;
          try {
            parsed = JSON.parse(command.ref);
          } catch {
            setState((current) =>
              statusLine(current, "credential ref must be valid JSON"),
            );
            return;
          }
          const bridge = options.connect;
          if (bridge === undefined) {
            setState((current) =>
              statusLine(
                current,
                "/connect import needs a provider bridge in this host",
              ),
            );
            return;
          }
          await bridge.importCredentialRef(parsed as never).then(
            () => {
              void options.onConnectChange?.();
              setState((current) =>
                statusLine(current, "credential ref validated"),
              );
            },
            (cause: unknown) => reportConnectError(cause),
          );
          return;
        }
      }
    },
    [options, addKeyAndPickModel, mutateConnect, reportConnectError],
  );

  const drainEffects = useCallback(
    (pending: readonly Effect[]) => {
      for (const effect of pending) {
        switch (effect.kind) {
          case "abort":
            abort.current?.abort();
            break;
          case "exit":
            exit();
            break;
          case "resetAgent":
            options.agent.reset();
            break;
          case "submit":
            void run(effect.prompt);
            break;
          case "resolveApproval": {
            if (effect.remember)
              remembered.current.add(commandPattern(effect.command));
            approvalResolve.current?.(effect.choice !== "deny");
            approvalResolve.current = null;
            break;
          }
          case "connectCommand":
            void options.onCommand?.(effect.text);
            void runConnectCommand(effect.text);
            break;
          case "connectAddKey": {
            const bridge = options.connect;
            if (bridge === undefined) {
              setState((current) =>
                statusLine(
                  current,
                  "/connect needs a provider bridge in this host",
                ),
              );
              break;
            }
            void addKeyAndPickModel(
              bridge,
              effect.provider,
              effect.secret,
              undefined,
              bridge.providers(),
            );
            break;
          }
          case "connectUseModel":
            void mutateConnect(
              (bridge) => bridge.use(effect.ref),
              () => `using ${effect.ref}`,
            );
            break;
          case "useModel": {
            const bridge = options.connect;
            if (bridge === undefined) {
              setState((current) =>
                statusLine(
                  current,
                  "model selection needs a provider bridge in this host",
                ),
              );
              break;
            }
            void bridge
              .use(effect.ref)
              .then((selected) =>
                bridge
                  .setEffort(effect.effort)
                  .then((view) => ({ selected, view })),
              )
              .then(async ({ view }) => {
                await options.onConnectChange?.();
                setState((current) =>
                  applyConnectSelection(current, view, options),
                );
              })
              .catch(reportConnectError);
            break;
          }
          case "setTheme":
            setThemeOverride(effect.theme);
            break;
        }
      }
    },
    [addKeyAndPickModel, exit, mutateConnect, options, run, runConnectCommand],
  );

  useEffect(() => {
    if (state.effects.length === 0) return;
    const pending = state.effects;
    setState((current) => ({
      ...current,
      effects: current.effects.slice(pending.length),
    }));
    drainEffects(pending);
  }, [state.effects, drainEffects]);

  useInput((input, key) => {
    const event = toInputEvent(input, key, Date.now());
    setState((current) => handleInput(current, event));
  });

  usePaste((text) => {
    setState((current) =>
      handleInput(current, { kind: "paste", text, now: Date.now() }),
    );
  });

  return (
    <ThemeProvider theme={activeTheme}>
      <Box
        flexDirection="column"
        height={rows}
        paddingX={2}
        backgroundColor={activeTheme.color.background.hex}
      >
        <Header hint={hintFor(state)} />
        {transcriptWindow.items.length > 0 || state.live.length > 0 ? (
          <Box flexDirection="column">
            {transcriptWindow.hiddenOlder > 0 ? (
              <Text color={activeTheme.color.textFaint.hex}>
                {`↑ ${transcriptWindow.hiddenOlder} older · pgup/pgdn scroll`}
              </Text>
            ) : null}
            {[...transcriptWindow.items, ...state.live].map((item) => (
              <TranscriptItemView
                key={item.id}
                item={item}
                reasoning={state.ui.showReasoning}
                showToolCalls={state.ui.showToolCalls}
              />
            ))}
          </Box>
        ) : null}
        {state.approval === null ? null : (
          <ApprovalView approval={state.approval} />
        )}
        <ConnectOverlayView state={state} />
        <Box flexDirection="column" marginTop={1}>
          <RunStatus phase={state.run.phase} startedAt={state.run.startedAt} />
        </Box>
        <Composer state={state.composer} menu={menu} />
        <Box flexDirection="column" paddingX={1}>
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

function id(): string {
  return Math.random().toString(36).slice(2);
}
