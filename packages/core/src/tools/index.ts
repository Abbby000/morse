import { z } from "zod";
import { toolCapabilityId } from "../capabilities";
import { evaluatePolicy } from "../policy";
import { MorseError } from "../agent/errors";
import { bashTool } from "./bash";
import { editTool } from "./edit";
import { expandTool } from "./expand";
import { listTool } from "./list";
import { readTool } from "./read";
import { capToolOutput } from "./output-cap";
import { searchTool } from "./search";
import { writeTool } from "./write";
import type { Tool, ToolContext, ToolResult } from "../agent/types";

export {
  capToolOutput,
  createOutputStore,
  DEFAULT_MAX_TOOL_OUTPUT_CHARS,
  expandToolOutput,
  InMemoryOutputStore,
  type OutputStore,
  type ToolOutputLimits,
} from "./output-cap";

/**
 * A tool as the registry sees it: the tool's identity, its Zod schema, and one
 * validating entry point. The schema is the only argument parser, so the JSON
 * schema sent to the model and the validation applied to the arguments can
 * never drift apart.
 */
export type ToolEntry = {
  name: string;
  description: string;
  schema: z.ZodType;
  execute(args: unknown, ctx: ToolContext): Promise<ToolResult>;
};

/** One tool in the function format the Responses API expects. */
export type ToolDefinition = {
  type: "function";
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

/**
 * Turns a typed tool into a registry entry. The arguments are parsed here,
 * once, with the same Zod schema that produces the JSON schema for the model.
 */
export function defineTool<A>(tool: Tool<A>): ToolEntry {
  return {
    name: tool.name,
    description: tool.description,
    schema: tool.schema,
    execute(args: unknown, ctx: ToolContext): Promise<ToolResult> {
      return tool.execute(tool.schema.parse(args), ctx);
    },
  };
}

/** The single list of tools. The registry and the wire payload both come from it. */
export const TOOLS: readonly ToolEntry[] = [
  defineTool(readTool),
  defineTool(editTool),
  defineTool(writeTool),
  defineTool(searchTool),
  defineTool(listTool),
  defineTool(bashTool),
  defineTool(expandTool),
];

export function createToolRegistry(
  tools: readonly ToolEntry[],
): Map<string, ToolEntry> {
  const registry = new Map<string, ToolEntry>();
  for (const tool of tools) {
    if (registry.has(tool.name)) {
      throw new MorseError("provider", `duplicate tool name "${tool.name}"`);
    }
    registry.set(tool.name, tool);
  }
  return registry;
}

const REGISTRY = createToolRegistry(TOOLS);

export function toolNames(): string[] {
  return TOOLS.map((tool) => tool.name);
}

export function findTool(name: string): ToolEntry | undefined {
  return REGISTRY.get(name);
}

/** The tool payload sent to the model, derived from TOOLS and its Zod schemas. */
export function toolDefinitions(
  tools: readonly ToolEntry[] = TOOLS,
): ToolDefinition[] {
  return tools.map((tool) => ({
    type: "function",
    name: tool.name,
    description: tool.description,
    parameters: z.toJSONSchema(tool.schema, {
      target: "draft-2020-12",
      io: "input",
    }),
  }));
}

/**
 * Runs one tool from a given list. Arguments are parsed here, once, and a parse
 * failure is a result the model can correct, not an exception.
 */
export async function runToolIn(
  tools: readonly ToolEntry[],
  name: string,
  args: unknown,
  ctx: ToolContext,
): Promise<ToolResult> {
  const tool = tools.find((entry) => entry.name === name);
  if (!tool) {
    return {
      ok: false,
      error: `unknown tool "${name}". Available tools: ${tools.map((entry) => entry.name).join(", ")}`,
    };
  }
  const capability = toolCapabilityId(tool.name);
  if (
    ctx.capabilities !== undefined &&
    (capability === null || !ctx.capabilities.allows(capability))
  ) {
    return {
      ok: false,
      unavailable: "unavailable",
      error:
        capability === null
          ? `tool "${tool.name}" has no capability grant`
          : `tool "${tool.name}" needs capability ${capability}`,
    };
  }

  if (ctx.pep !== undefined) {
    const { evaluation, request } = evaluatePolicy(ctx.pep, {
      action: {
        id: `${tool.name}:${crypto.randomUUID()}`,
        capability: tool.name,
        params: paramsRecord(args),
      },
      mode: ctx.policyMode ?? "apply",
      cwd: ctx.cwd,
    });
    if (request === null) {
      const reason = evaluation.decision.reason;
      return {
        ok: false,
        error: reason
          ? `tool "${tool.name}" was denied by policy: ${reason}`
          : `tool "${tool.name}" was denied by policy`,
      };
    }
  }

  try {
    const result = await tool.execute(args, ctx);
    if (ctx.outputStore === undefined) return result;
    return capToolOutput(result, {
      store: ctx.outputStore,
      maxChars: ctx.maxToolOutputChars,
    });
  } catch (cause) {
    if (ctx.signal.aborted) throw cause;
    if (cause instanceof MorseError && cause.kind === "cancelled") throw cause;
    if (cause instanceof MorseError && cause.kind === "unavailable") {
      return { ok: false, unavailable: cause.kind, error: cause.message };
    }
    if (cause instanceof z.ZodError) {
      return { ok: false, error: describeIssues(tool.name, cause) };
    }
    return {
      ok: false,
      error: `tool "${tool.name}" failed: ${describe(cause)}`,
    };
  }
}

/**
 * Runs one tool from the registry as it stands. Hot reload replaces entries in
 * that list, so a running agent picks up a changed tool.
 */
export async function runTool(
  name: string,
  args: unknown,
  ctx: ToolContext,
): Promise<ToolResult> {
  return runToolIn(TOOLS, name, args, ctx);
}

function describeIssues(name: string, error: z.ZodError): string {
  const details = error.issues.map((issue) => {
    const where =
      issue.path.length > 0
        ? issue.path.map((part) => String(part)).join(".")
        : "(root)";
    return `${where}: ${issue.message}`;
  });
  return `${name}: invalid arguments - ${details.join("; ")}`;
}

function paramsRecord(args: unknown): Record<string, unknown> {
  if (args !== null && typeof args === "object" && !Array.isArray(args)) {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(args)) out[key] = value;
    return out;
  }
  return {};
}

function describe(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  return String(cause);
}
