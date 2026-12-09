import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

type ModuleManifest = {
  readonly version: number;
  readonly modules: readonly {
    readonly directory: string;
    readonly files: readonly string[];
  }[];
};

const ROOT = resolve(import.meta.dir, "..");

export function checkModules(root = ROOT): string[] {
  const manifest = JSON.parse(
    readFileSync(resolve(root, "modules.json"), "utf8"),
  ) as ModuleManifest;

  if (manifest.version !== 1) {
    return ["unsupported module manifest version"];
  }

  const banned = new Set(["utils.ts", "helpers.ts", "shared.ts", "common.ts"]);
  const failures: string[] = [];

  for (const module of manifest.modules) {
    const directory = resolve(root, module.directory);
    for (const name of module.files) {
      if (!existsSync(resolve(directory, name))) {
        failures.push(`${module.directory}/${name} is missing`);
      }
    }
    for (const entry of readdirSync(directory)) {
      if (banned.has(entry))
        failures.push(`${module.directory}/${entry} is too generic`);
    }
    const index = resolve(directory, "index.ts");
    if (existsSync(index) && !readFileSync(index, "utf8").includes("export ")) {
      failures.push(`${module.directory}/index.ts exports nothing`);
    }
  }

  return failures;
}

if (import.meta.main) {
  const failures = checkModules();
  if (failures.length > 0) {
    for (const failure of failures) console.error(failure);
    process.exit(1);
  }
  const manifest = JSON.parse(
    readFileSync(resolve(ROOT, "modules.json"), "utf8"),
  ) as ModuleManifest;
  console.log(`modules ok (${manifest.modules.length})`);
}
