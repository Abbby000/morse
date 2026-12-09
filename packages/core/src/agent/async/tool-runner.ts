/**
 * Runs registry tools through the async scheduler (A5 dispatch glue).
 * The scheduler owns handles, idempotency, concurrency, timeout, cancel,
 * and steer boxes; this runner only maps a scheduler request onto the
 * existing dispatch (runToolIn), preserving its validation, capability,
 * policy, output-cap, and abort semantics.
 */
import type { ToolContext } from "../types";
import { runToolIn, type ToolEntry } from "../../tools/index";
import type { AsyncToolRequest } from "../../protocols/async-tool";
import type { AsyncToolRunner } from "./scheduler";

export function createToolRunner(deps: {
  readonly tools: readonly ToolEntry[];
  /** Build the dispatch context for one call; signal comes from the scheduler. */
  readonly context: (
    request: AsyncToolRequest,
    signal: AbortSignal,
  ) => ToolContext;
}): AsyncToolRunner {
  return async (request, { signal }) => {
    const ctx = deps.context(request, signal);
    return runToolIn(deps.tools, request.toolName, request.args, {
      ...ctx,
      signal,
    });
  };
}
