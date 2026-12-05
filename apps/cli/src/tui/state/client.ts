import { MorseTui, type InkTuiOptions } from "../shell";
import type { Theme } from "@morse/ui/theme";

export type MorseClient = {
  readonly options: InkTuiOptions;
  readonly theme: Theme;
};

export function createMorseClient(
  options: InkTuiOptions,
  theme: Theme,
): MorseClient {
  return { options, theme };
}
