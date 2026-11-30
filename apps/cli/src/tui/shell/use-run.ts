import type { ApprovalRequest } from "@morse/core";
import { MorseError } from "@morse/core";
import { useCallback, useEffect } from "react";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { ApprovalCoordinator } from "../approval";
import { beginRun, finishRun } from "../input";
import { notice, reduce } from "../state";
import type { AppState } from "../types";
import type { InkTuiOptions } from "./bootstrap";

type SetState = Dispatch<SetStateAction<AppState>>;

export function useRun(
  options: InkTuiOptions,
  setState: SetState,
  approvalGate: ApprovalCoordinator,
  abort: RefObject<AbortController | null>,
): (prompt: string) => Promise<void> {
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
      approvalGate.request(request, ({ id: promptId, request: prompt }) => {
        setState((current) => ({
          ...current,
          approval: {
            id: promptId,
            request: prompt,
            selected: 0,
            choices: ["allow_once", "allow_session", "deny"],
          },
          composer: { ...current.composer, locked: true },
          run: { ...current.run, phase: "awaiting_approval" },
        }));
      }),
    [approvalGate],
  );

  useEffect(() => {
    const bridge = options.approvalBridge;
    if (bridge === undefined) return;
    bridge.request = askApproval;
    return () => {
      bridge.request = undefined;
    };
  }, [options.approvalBridge, askApproval]);

  useEffect(() => () => approvalGate.dispose(), [approvalGate]);

  return run;
}
