import { readFile, stat } from "node:fs/promises";

const LIMIT = 50 * 1024;

/** Binary assets such as images and fonts are not source and are not split. */
async function isBinary(path: string): Promise<boolean> {
  const handle = await readFile(path);
  const head = handle.subarray(0, Math.min(handle.length, 8192));
  return head.includes(0);
}

const staged = process.argv.slice(2);
const oversized: Array<{ path: string; kb: number }> = [];
for (const path of staged) {
  try {
    const info = await stat(path);
    if (!info.isFile() || info.size <= LIMIT) continue;
    if (await isBinary(path)) continue;
    oversized.push({ path, kb: Math.round(info.size / 1024) });
  } catch {
    // staged deletion: the path no longer exists, nothing to measure
  }
}

if (oversized.length > 0) {
  for (const { path, kb } of oversized) {
    console.error(
      `${path} is ${kb}KB (limit 50KB). Split it by responsibility before committing.`,
    );
  }
  process.exit(1);
}
