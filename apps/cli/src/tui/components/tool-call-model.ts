import {
  toolDetailLimit,
  toolDetailLines,
  toolHeading as sharedToolHeading,
  type DetailLine,
  type ToolHeading,
} from "@morse/ui";
import type { ToolCallState } from "../types";

export type { ToolHeading };

export function toolHeading(call: ToolCallState): ToolHeading {
  return sharedToolHeading(call);
}

export function toolDetails(call: ToolCallState): readonly DetailLine[] {
  return toolDetailLines(call, toolDetailLimit(call.info.name));
}
