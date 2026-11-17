import { startInkTui } from "./ink-app";
import type { InkTuiOptions } from "./ink-app";

/** The interactive terminal session is rendered exclusively by Ink. */
export type StartTuiOptions = InkTuiOptions;

export async function startTui(options: StartTuiOptions): Promise<void> {
  return startInkTui(options);
}
