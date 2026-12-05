/**
 * Tool path resolution lives in the runtime confinement module (A-03).
 * This barrel keeps the settled import path for callers and tests.
 */
export { resolveInside, type PathResolution } from "../../runtime/fs";
