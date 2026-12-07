import type { ThemeMode } from "@morse/ui/theme";
import { useCallback, useEffect } from "react";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { ApprovalCoordinator } from "../approval";
import { takeEffects } from "../state/effects";
import { selectComposerModel } from "../../models/model-selection";
import { readRecording } from "../../classic/resume";
import { statusLine } from "../state/state";
import type { AppState, Effect } from "../types";
import type { InkTuiOptions } from "./bootstrap";
import {
  applyConnectSelection,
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
    reloadAgent,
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
          case "resume":
            void readRecording(effect.file).then(
              (recording) => {
                options.agent.resume(recording.items);
                const notes: string[] = [];
                if (recording.droppedCalls > 0) {
                  notes.push(
                    `${recording.droppedCalls} unfinished tool call dropped`,
                  );
                }
                if (recording.unknownTypes.length > 0) {
                  notes.push(`ignored ${recording.unknownTypes.join(", ")}`);
                }
                const suffix =
                  notes.length > 0 ? ` · ${notes.join(" · ")}` : "";
                setState((current) =>
                  statusLine(
                    current,
                    `resumed ${recording.items.length} items from ${effect.file}${suffix}`,
                  ),
                );
              },
              (cause: unknown) =>
                setState((current) =>
                  statusLine(
                    current,
                    cause instanceof Error ? cause.message : String(cause),
                  ),
                ),
            );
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
            void selectComposerModel(bridge, effect.ref, effect.effort)
              .then(async (view) => {
                setState((current) =>
                  applyConnectSelection(current, view, options),
                );
                await reloadAgent();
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
    [
      addKeyAndPickModel,
      exit,
      mutateConnect,
      options,
      reloadAgent,
      run,
      runConnectCommand,
      setState,
    ],
  );

  useEffect(() => {
    if (effects.length === 0) return;
    const { pending } = takeEffects(effects, effects.length);
    setState((current) => ({
      ...current,
      effects: takeEffects(current.effects, pending.length).remaining,
    }));
    drainEffects(pending);
  }, [effects, drainEffects]);
}
