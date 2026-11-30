import { toolDetailLines, type DetailLine } from "@morse/ui";
import type { ToolCallState } from "../types";

export type ToolHeading = {
  readonly text: string;
  readonly muted: boolean;
};

function stringArg(call: ToolCallState, key: string): string | undefined {
  const value = call.info.args[key];
  return typeof value === "string" ? value : undefined;
}

function firstFilePath(call: ToolCallState): string | undefined {
  const files = call.info.args["files"];
  if (!Array.isArray(files)) return undefined;
  const first = files[0];
  if (first === null || typeof first !== "object") return undefined;
  if (!("path" in first) || typeof first.path !== "string") return undefined;
  return first.path;
}

export function toolHeading(call: ToolCallState): ToolHeading {
  const name = call.info.name;
  if (name === "bash" || name === "shell") {
    return {
      text: `ran ${stringArg(call, "command") ?? call.summary}`,
      muted: false,
    };
  }
  if (name === "read") {
    return {
      text: `read ${stringArg(call, "path") ?? call.summary}`,
      muted: true,
    };
  }
  if (name === "edit") {
    return {
      text: `edit ${stringArg(call, "path") ?? call.summary}`,
      muted: false,
    };
  }
  if (name === "write") {
    return {
      text: `write ${firstFilePath(call) ?? call.summary}`,
      muted: false,
    };
  }
  if (name === "search" || name === "grep") {
    return {
      text: `search ${stringArg(call, "pattern") ?? stringArg(call, "query") ?? call.summary}`,
      muted: false,
    };
  }
  return {
    text: `${name} ${call.summary}`.trim(),
    muted: false,
  };
}

export function toolDetails(call: ToolCallState): readonly DetailLine[] {
  return toolDetailLines(call, detailLimit(call));
}

function detailLimit(call: ToolCallState): number {
  switch (call.info.name) {
    case "bash":
    case "shell":
      return 3;
    case "search":
    case "grep":
    case "glob":
    case "rg":
    case "fd":
      return 2;
    case "edit":
    case "write":
      return 5;
    case "read":
    case "list":
      return 0;
    default:
      return 3;
  }
}
