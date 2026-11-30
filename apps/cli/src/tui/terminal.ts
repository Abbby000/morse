export type TuiOutputStream = NodeJS.WritableStream & {
  readonly isTTY?: boolean;
  readonly columns?: number;
  readonly rows?: number;
  readonly destroyed?: boolean;
  readonly writableEnded?: boolean;
};

const BEGIN_SYNC = "\u001b[?2026h";
const END_SYNC = "\u001b[?2026l";

function stripSyncMarkers(text: string): string {
  return text.split(BEGIN_SYNC).join("").split(END_SYNC).join("");
}

function isWriteCallback(
  value: unknown,
): value is (error?: Error | null) => void {
  return typeof value === "function";
}

/**
 * Ink wraps every frame in DEC 2026 markers when stdout is a TTY. Pass the
 * stream through a proxy when the terminal cannot honor that mode, so the
 * frame still reaches the terminal without the markers.
 */
export function withoutSynchronizedOutput(
  stdout: TuiOutputStream,
): TuiOutputStream {
  const handler: ProxyHandler<TuiOutputStream> = {
    get(target, property) {
      if (property === "write") {
        return (chunk: string | Uint8Array, ...args: unknown[]): boolean => {
          if (typeof chunk !== "string") {
            return Reflect.apply(target.write, target, [chunk, ...args]);
          }

          const filtered = stripSyncMarkers(chunk);
          if (filtered === "") return true;
          if (args.length === 0) return target.write(filtered);
          if (args.length === 1 && isWriteCallback(args[0])) {
            return target.write(filtered, args[0]);
          }
          return Reflect.apply(target.write, target, [chunk, ...args]);
        };
      }

      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  };

  return new Proxy(stdout, handler);
}
