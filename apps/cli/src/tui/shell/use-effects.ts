import type { ThemeMode } from "@morse/ui";
import { useCallback, useEffect } from "react";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { ApprovalCoordinator } from "../approval";
import { statusLine } from "../state";
import type { AppState, Effect } from "../types";
import type { InkTuiOptions } from "./bootstrap";
import {
  applyConnectSelection,
  mergeConnectViews,
  type useConnectCommands,
} from "./use-connect-commands";

type Input = {
  readonly options: InkTuiOptions;
  readonly setState: Dispatch<SetStateAction<AppState>>;
  readonly abort: RefObject<AbortController | null>;
  readonly approvalGate: ApprovalCoordinator;
  readonly setThemeOverride: Dispatch<
    SetStateAction<ThemeMode | "auto" | undefined>
  >;
  readonly exit: () => void;
  readonly run: (prompt: string) => Promise<void>;
  readonly connect: ReturnType<typeof useConnectCommands>;
  readonly effects: readonly Effect[];
};

export function useEffects(input: Input): void {
  const {
    options,
    setState,
    abort,
    approvalGate,
    setThemeOverride,
    exit,
    run,
    connect,
    effects,
  } = input;
  const {
    addKeyAndPickModel,
    mutateConnect,
    reportConnectError,
    runConnectCommand,
  } = connect;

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
          case "resolveApproval":
            approvalGate.resolve(
              effect.id,
              effect.choice !== "deny",
              effect.remember,
            );
            break;
          case "connectCommand":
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
            void mutateConnect((bridge) => bridge.use(effect.ref));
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
              .then(async (view) => {
                const selected =
                  effect.effort === undefined
                    ? view
                    : mergeConnectViews(
                        view,
                        await bridge.setEffort(effect.effort),
                      );
                await options.onConnectChange?.();
                setState((current) =>
                  applyConnectSelection(current, selected, options),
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
    if (effects.length === 0) return;
    const pending = effects;
    setState((current) => ({
      ...current,
      effects: current.effects.slice(pending.length),
    }));
    drainEffects(pending);
  }, [effects, drainEffects]);
}
