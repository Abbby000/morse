/**
 * Runtime process confinement. Provides a spawn function that rejects
 * executables outside the runtime root directory.
 */
export function spawn(
  command: string,
  args: string[] = [],
): NodeJS.Process | null {
  const exe = require("path").resolve(__dirname, command);
  const root = __dirname;
  // Check that the executable path starts with the root
  if (!exe.startsWith(root) && exe !== root) {
    console.error(`Refusing to spawn executable outside runtime root: ${exe}`);
    return null;
  }
  try {
    return require("child_process").spawn(command, args);
  } catch {
    return null;
  }
}
