export type TerminationSignal = "SIGTERM" | "SIGHUP";

/** Abort any active run, then let Ink restore terminal state on unmount. */
export function terminateTui(
  abort: { readonly current: AbortController | null },
  exit: () => void,
): void {
  abort.current?.abort();
  exit();
}

type SignalHost = {
  readonly on: (event: string, listener: () => void) => unknown;
  readonly off: (event: string, listener: () => void) => unknown;
};

/**
 * Funnel SIGTERM and SIGHUP into one callback. The returned unsubscribe removes
 * both listeners, so the caller can restore the previous signal behavior.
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
  const onTerm = listen("SIGTERM");
  const onHup = listen("SIGHUP");
  return () => {
    host.off("SIGTERM", onTerm);
    host.off("SIGHUP", onHup);
  };
}
