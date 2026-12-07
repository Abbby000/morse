export type TuiOutputStream = NodeJS.WritableStream & {
  readonly isTTY?: boolean;
  readonly columns?: number;
  readonly rows?: number;
  readonly destroyed?: boolean;
  readonly writableEnded?: boolean;
};

const BEGIN_SYNC = "\u001b[?2026h";
const END_SYNC = "\u001b[?2026l";
const SYNC_MARKERS = [BEGIN_SYNC, END_SYNC] as const;

/** The longest trailing fragment that could still become a sync marker. */
function partialMarkerTail(text: string): string {
  let tail = "";
  for (const marker of SYNC_MARKERS) {
    for (
      let size = Math.min(marker.length - 1, text.length);
      size > tail.length;
      size -= 1
    ) {
      if (text.endsWith(marker.slice(0, size))) {
        tail = text.slice(text.length - size);
        break;
      }
    }
  }
  return tail;
}

function isWriteCallback(
  value: unknown,
): value is (error?: Error | null) => void {
  return typeof value === "function";
}

/**
 * Ink wraps every frame in DEC 2026 markers when stdout is a TTY. Pass the
 * stream through a proxy when the terminal cannot honor that mode, so the
 * frame still reaches the terminal without the markers. A marker split across
 * two writes is held back until it is complete, while other escape sequences
 * pass through unchanged.
 */
export function withoutSynchronizedOutput(
  stdout: TuiOutputStream,
): TuiOutputStream {
  let pending = "";
  const stripSyncMarkers = (chunk: string): string => {
    const combined = pending + chunk;
    pending = "";
    const stripped = combined
      .split(BEGIN_SYNC)
      .join("")
      .split(END_SYNC)
      .join("");
    const tail = partialMarkerTail(stripped);
    pending = tail;
    return tail === ""
      ? stripped
      : stripped.slice(0, stripped.length - tail.length);
  };

  const handler: ProxyHandler<TuiOutputStream> = {
    get(target, property) {
      if (property === "write") {
        return (chunk: string | Uint8Array, ...args: unknown[]): boolean => {
          if (typeof chunk !== "string") {
            return Reflect.apply(target.write.bind(target), target, [
              chunk,
              ...args,
            ]) as boolean; // typed-ok: Reflect.apply returns any; stream write returns boolean
          }

          const filtered = stripSyncMarkers(chunk);
          if (filtered === "") return true;
          if (args.length === 0) return target.write(filtered);
          if (args.length === 1 && isWriteCallback(args[0])) {
            return target.write(filtered, args[0]);
          }
          return Reflect.apply(target.write.bind(target), target, [
            chunk,
            ...args,
          ]) as boolean; // typed-ok: Reflect.apply returns any; stream write returns boolean
        };
      }

      const value: unknown = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  };

  return new Proxy(stdout, handler);
}
