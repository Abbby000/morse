import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "..");

const modules: Readonly<Record<string, readonly string[]>> = {
  "packages/core/src/capabilities": [
    "ids.ts",
    "types.ts",
    "registry.ts",
    "index.ts",
  ],
  "packages/core/src/sandbox": ["types.ts", "policy.ts", "index.ts"],
  "packages/core/src/skills": [
    "types.ts",
    "parse.ts",
    "registry.ts",
    "index.ts",
  ],
  "packages/core/src/prompt": ["types.ts", "system.ts", "index.ts"],
  "packages/core/src/context": ["types.ts", "assemble.ts", "index.ts"],
  "packages/core/src/kernel": ["types.ts", "create-kernel.ts", "index.ts"],
  "packages/connect/src/model-adapter": ["types.ts", "adapter.ts", "index.ts"],
};

const banned = new Set(["utils.ts", "helpers.ts", "shared.ts", "common.ts"]);
const failures: string[] = [];

for (const [relative, required] of Object.entries(modules)) {
  const directory = resolve(root, relative);
  for (const name of required) {
    if (!existsSync(resolve(directory, name))) {
      failures.push(`${relative}/${name} is missing`);
    }
  }
  for (const entry of readdirSync(directory)) {
    if (banned.has(entry)) failures.push(`${relative}/${entry} is too generic`);
  }
  const source = readFileSync(resolve(directory, "index.ts"), "utf8");
  if (!source.includes("export "))
    failures.push(`${relative}/index.ts exports nothing`);
}

if (failures.length > 0) {
  for (const failure of failures) console.error(failure);
  process.exit(1);
}
console.log(`modules ok (${Object.keys(modules).length})`);
