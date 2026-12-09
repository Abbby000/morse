export type TerminationSignal = "SIGINT" | "SIGTERM" | "SIGHUP";

/** Abort any active run, then let Ink restore terminal state on unmount. */
export function terminateTui(
  abort: { readonly current: AbortController | null },
  exit: () => void,
): void {
  abort.current?.abort();
  exit();
}

type SignalListener = (value?: unknown) => void;

type SignalHost = {
  readonly on: (event: string, listener: SignalListener) => unknown;
  readonly off: (event: string, listener: SignalListener) => unknown;
};

export function formatCrash(error: unknown): string {
  if (error instanceof Error) return error.stack ?? error.message;
  return String(error);
}

/**
 * Report a crash through the same exit path as termination signals.
 * The returned unsubscribe removes both listeners.
 */
export function installCrashHandlers(
  host: SignalHost,
  onCrash: (error: unknown) => void,
): () => void {
  const onUncaught = (value?: unknown) => onCrash(value);
  const onUnhandled = (value?: unknown) => onCrash(value);
  host.on("uncaughtException", onUncaught);
  host.on("unhandledRejection", onUnhandled);
  return () => {
    host.off("uncaughtException", onUncaught);
    host.off("unhandledRejection", onUnhandled);
  };
}

/**
 * Funnel SIGINT, SIGTERM, and SIGHUP into one callback. The returned
 * unsubscribe removes all listeners, so the caller can restore the previous
 * signal behavior.
 */
export function installTerminationSignals(
  host: SignalHost,
  onSignal: (signal: TerminationSignal) => void,
): () => void {
  const listen = (signal: TerminationSignal): (() => void) => {
    const handler = () => onSignal(signal);
    host.on(signal, handler);
    return handler;
  };
  const onInt = listen("SIGINT");
  const onTerm = listen("SIGTERM");
  const onHup = listen("SIGHUP");
  return () => {
    host.off("SIGINT", onInt);
    host.off("SIGTERM", onTerm);
    host.off("SIGHUP", onHup);
  };
}
