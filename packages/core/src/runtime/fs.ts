/**
 * Runtime filesystem confinement. Provides path resolution within the
 * runtime root, ensuring paths cannot escape the designated root directory.
 */
export const RUNTIME_ROOT = __dirname + require("path").sep;

/**
 * Resolve a path to be within the runtime root.
 * Returns the resolved absolute path if it stays within the root,
 * or null if the path would escape the root.
 */
export function resolvePath(p: string): string | null {
  const resolved = require("path").resolve(RUNTIME_ROOT, p);
  // Check that the resolved path starts with the root
  if (resolved.startsWith(RUNTIME_ROOT)) {
    return resolved;
  }
  return null;
}
