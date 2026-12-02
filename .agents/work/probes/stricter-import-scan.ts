/**
 * Question: are any bare imports in apps/, packages/, scripts/ genuinely
 * undeclared in the nearest package.json? The shipped verify-stack.ts regex
 * also matches the word "import" inside string literals, so re-check with a
 * stricter statement-level regex and the same declaration rules.
 * Run: bun run .agents/work/probes/stricter-import-scan.ts
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { builtinModules } from "node:module";
import { dirname, join, relative, sep } from "node:path";

const root = process.cwd();
const walk = (dir: string, out: string[] = []): string[] => {
  for (const e of readdirSync(dir)) {
    if (e === "node_modules" || e === "dist" || e.startsWith(".git")) continue;
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
};
const all = walk(root);
const pkgs = all.filter((f) => f.endsWith(`${sep}package.json`));
const declared = (p: any) => ({ ...p.dependencies, ...p.devDependencies, ...p.peerDependencies, ...p.optionalDependencies });
const workspaceNames = new Set(pkgs.map((f) => JSON.parse(readFileSync(f, "utf8")).name).filter(Boolean));
const builtins = new Set([...builtinModules, ...builtinModules.map((m) => `node:${m}`)]);
const nearest = (file: string) => {
  let d = dirname(file);
  while (d.startsWith(root)) {
    const p = join(d, "package.json");
    if (existsSync(p)) return JSON.parse(readFileSync(p, "utf8"));
    d = dirname(d);
  }
  return JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
};
// Only statement-form imports/exports with a `from`, plus bare `import "x"`.
const re = /(?:^|\n)\s*(?:import|export)\s+(?:type\s+)?[^'"\n;]*?\bfrom\s*['"]([^'"]+)['"]|(?:^|\n)\s*import\s*['"]([^'"]+)['"]/g;
const bad: string[] = [];
for (const r of ["apps", "packages", "scripts"]) {
  for (const file of all.filter((f) => f.startsWith(join(root, r) + sep) && /\.(m|c)?(t|j)sx?$/.test(f))) {
    const text = readFileSync(file, "utf8");
    const pkg = nearest(file);
    const d = declared(pkg);
    for (const m of text.matchAll(re)) {
      const spec = m[1] ?? m[2];
      if (!spec || spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("#")) continue;
      if (spec === "bun" || spec.startsWith("bun:") || builtins.has(spec) || workspaceNames.has(spec)) continue;
      const name = spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0]!;
      if (!(name in d) && name !== pkg.name) bad.push(`${relative(root, file)} -> ${name}`);
    }
  }
}
console.log(bad.length === 0 ? "stricter import scan: no undeclared bare imports found" : bad.join("\n"));
