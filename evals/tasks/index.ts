import { smokeTasks } from "./smoke.ts";
import type { EvalTask } from "../types.ts";

export { smokeTasks } from "./smoke.ts";

/** Full set; grows beyond the smoke set as eval coverage is added. */
export const allTasks: readonly EvalTask[] = [...smokeTasks];
