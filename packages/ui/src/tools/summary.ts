import { truncate } from "../layout/format";
import type { ToolCallView } from "./types";

/** The one argument a person reads for a tool call. */
export function summarizeToolArgs(
  name: string,
  args: Record<string, unknown>,
): string {
  if (typeof args["command"] === "string") return args["command"];
  if (typeof args["path"] === "string") return args["path"];
  if (name === "list") return ".";
  if (typeof args["query"] === "string") return args["query"];
  if (typeof args["pattern"] === "string") return args["pattern"];
  if (Array.isArray(args["files"])) {
    return args["files"]
      .map((file: unknown) => {
        if (typeof file !== "object" || file === null || !("path" in file))
          return undefined;
        return typeof file.path === "string" ? file.path : undefined;
      })
      .filter((path): path is string => path !== undefined)
      .join(", ");
  }
  const json = JSON.stringify(args);
  return json === undefined || json === "{}" ? "" : json;
}

/** The last path segment a call names, without its directories. */
export function callFileName(call: ToolCallView): string | undefined {
  const path = call.info.args["path"];
  const value = typeof path === "string" ? path : call.summary;
  if (value.length === 0 || value.includes("\n")) return undefined;
  const segments = value.split(/[\\/]/).filter((part) => part.length > 0);
  const name = segments.at(-1);
  return name === undefined ? undefined : truncate(name, 24);
}
