import { z } from "zod";
import type { Tool } from "../agent/types";
import { expandToolOutput } from "./output-cap";

const ExpandArgsSchema = z.strictObject({
  ref: z.string().min(1),
  start: z.number().int().min(0).optional(),
  end: z.number().int().min(0).optional(),
});

type ExpandArgs = z.infer<typeof ExpandArgsSchema>;

export const expandTool: Tool<ExpandArgs> = {
  name: "expand",
  description:
    "Expand a capped tool output back to its full stored text. `ref` is the expand reference named in a capped output marker, such as `tool-output:0123abcd`. Optional `start` and `end` are char offsets into the stored text, with `end` exclusive, so one segment can be returned without resending the whole output. A reference is only valid in the session whose output store issued it.",
  schema: ExpandArgsSchema,
  async execute(args, ctx) {
    const store = ctx.outputStore;
    if (store === undefined) {
      return {
        ok: false,
        error: `expand reference "${args.ref}" cannot be resolved: no output store is configured.`,
      };
    }

    const full = store.expand(args.ref);
    if (full === undefined) {
      return {
        ok: false,
        error: `unknown expand reference "${args.ref}". It is not stored in this session; use the reference named in a capped output marker.`,
      };
    }

    if (args.start === undefined && args.end === undefined) {
      return { ok: true, output: full };
    }

    const text = expandToolOutput(store, args.ref, {
      start: args.start ?? 0,
      ...(args.end !== undefined ? { end: args.end } : {}),
    });
    if (text === undefined) {
      const endPart = args.end !== undefined ? ` end=${args.end}` : "";
      return {
        ok: false,
        error: `invalid char range start=${args.start ?? 0}${endPart} for expand reference "${args.ref}", which holds ${full.length} chars.`,
      };
    }
    return { ok: true, output: text };
  },
};
