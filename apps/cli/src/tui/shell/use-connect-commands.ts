import type {
  ConnectBridge,
  ConnectProviderView,
  ConnectView,
} from "../../connect";
import {
  CONNECT_HELP,
  formatConnectKeys,
  formatConnectModels,
  formatConnectProviders,
  formatConnectStatus,
  modelListForProvider,
  parseConnectCommand,
} from "../../connect-command";
import { useCallback } from "react";
import type { Dispatch, SetStateAction } from "react";
import {
  closeConnect,
  openConnect,
  setConnectBusy,
  setConnectMessage,
  setSessionSelection,
  statusLine,
  type TuiConfig,
} from "../state";
import type { AppState } from "../types";
import type { InkTuiOptions } from "./bootstrap";

export function applyConnectSelection(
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

export function mergeConnectViews(
  base: ConnectView,
  patch: ConnectView,
): ConnectView {
  return { ...base, ...patch };
}

export function useConnectCommands(
  options: InkTuiOptions,
  setState: Dispatch<SetStateAction<AppState>>,
) {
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
    async (work: (bridge: ConnectBridge) => Promise<ConnectView>) => {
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
          applyConnectSelection(closeConnect(current), view, options),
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
            (view) => {
              void options.onConnectChange?.();
              setState((current) =>
                applyConnectSelection(current, view, options),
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
            if (resolved.keyOptional) {
              await addKeyAndPickModel(
                bridge,
                resolved.id,
                "",
                command.label,
                providers,
              );
              return;
            }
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
          await mutateConnect((active) => active.selectKey(command.id));
          return;
        case "removeKey":
          await mutateConnect((active) => active.removeKey(command.id));
          return;
        case "refresh": {
          const provider =
            command.provider === undefined
              ? undefined
              : (bridge.resolveProvider(command.provider)?.id ??
                command.provider);
          await mutateConnect((active) => active.refresh(provider));
          return;
        }
        case "use": {
          if (command.ref === "codex") {
            await mutateConnect((active) => active.useCodex());
          } else {
            await mutateConnect((active) => active.use(command.ref));
          }
          return;
        }
        case "effort": {
          const effort = command.effort === "none" ? undefined : command.effort;
          await mutateConnect((active) => active.setEffort(effort));
          return;
        }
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
            (view) => {
              void options.onConnectChange?.();
              setState((current) =>
                applyConnectSelection(current, view, options),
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

  return {
    reportConnectError,
    addKeyAndPickModel,
    mutateConnect,
    runConnectCommand,
  };
}
