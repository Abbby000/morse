import { stdin as inputStdin, stdout as outputStdout } from "node:process";
import { useInput, usePaste } from "ink";
import { useEffect } from "react";
import type { Dispatch, SetStateAction } from "react";
import { handleInput } from "../input";
import { toInputEvent } from "../input/keys";
import type { AppState } from "../types";
import { wheelDirection } from "./wheel";

export function useTerminalInput(
  setState: Dispatch<SetStateAction<AppState>>,
): void {
  useInput((input, key) => {
    const event = toInputEvent(input, key, Date.now());
    setState((current) => handleInput(current, event));
  });

  usePaste((text) => {
    setState((current) =>
      handleInput(current, { kind: "paste", text, now: Date.now() }),
    );
  });

  useEffect(() => {
    if (!inputStdin.isTTY || !outputStdout.isTTY) return;
    outputStdout.write("\u001b[?1000h\u001b[?1006h");
    const onData = (data: Buffer | string) => {
      const direction = wheelDirection(data.toString());
      if (direction === null) return;
      setState((current) =>
        handleInput(current, {
          kind: "key",
          input: "",
          key: direction === "up" ? { pageUp: true } : { pageDown: true },
          now: Date.now(),
        }),
      );
    };
    inputStdin.on("data", onData);
    return () => {
      inputStdin.off("data", onData);
      outputStdout.write("\u001b[?1000l\u001b[?1006l");
    };
  }, []);
}
