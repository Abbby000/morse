/**
 * Import-cycle gate over production sources.
 *
 *   bun scripts/check-cycles.ts            check against the baseline
 *   bun scripts/check-cycles.ts --write    record current cycle groups
 *
 * Edges are runtime imports only: `import type`, inline `type`
 * specifiers on their own, and `export type … from` are erased by the
 * compiler and never form runtime cycles, so they are ignored.
 * Relative specifiers resolve inside the tree; workspace package
 * specifiers resolve through each package's `exports` map. Bare
 * external specifiers are leaves. Comments are stripped before the
 * scan, so a quote or comment marker inside a string literal can
 * still hide an edge — the same known blind spot as check-hygiene.
 *
 * Cycle groups (strongly connected components) are ratcheted in
 * `scripts/cycle-baseline.json`: a new group fails the gate.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import {
  compareBaseline,
  isRecord,
  readBaseline,
  serializeBaseline,
  type Baseline,
} from "./baseline";
import { listSourceFiles } from "./source-walk";

export const BASELINE_RELATIVE = join("scripts", "cycle-baseline.json");
export const SCAN_DIRS = ["apps", "packages"] as const;

export type ImportEdge = {
  readonly specifier: string;
  readonly kind: "value" | "type";
};

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, " "))
    .replace(/\/\/[^\n]*/g, "");
}

/** Runtime and type edges named by one source file. */
export function parseImports(source: string): readonly ImportEdge[] {
  const code = stripComments(source);
  const edges: ImportEdge[] = [];
  const statement =
    /\b(?:import|export)\s+(type\s+)?(?:[^"'();]*?\s+from\s+)?["']([^"']+)["']/g;
  for (const match of code.matchAll(statement)) {
    edges.push({
      specifier: match[2] ?? "",
      kind: match[1] === undefined ? "value" : "type",
    });
  }
  const dynamic = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;
  for (const match of code.matchAll(dynamic)) {
    edges.push({ specifier: match[1] ?? "", kind: "value" });
  }
  const required = /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g;
  for (const match of code.matchAll(required)) {
    edges.push({ specifier: match[1] ?? "", kind: "value" });
  }
  return edges;
}

/** Node finish order from iterative DFS over every component. */
function finishOrderOf(
  nodes: readonly string[],
  edges: ReadonlyMap<string, readonly string[]>,
): readonly string[] {
  const visited = new Set<string>();
  const finishOrder: string[] = [];
  for (const start of nodes) {
    if (visited.has(start)) continue;
    const stack: { readonly node: string; readonly next: number }[] = [
      { node: start, next: 0 },
    ];
    visited.add(start);
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      if (frame === undefined) break;
      const targets = edges.get(frame.node) ?? [];
      if (frame.next < targets.length) {
        const target = targets[frame.next] ?? "";
        stack[stack.length - 1] = { node: frame.node, next: frame.next + 1 };
        if (target !== "" && !visited.has(target)) {
          visited.add(target);
          stack.push({ node: target, next: 0 });
        }
      } else {
        finishOrder.push(frame.node);
        stack.pop();
      }
    }
  }
  return finishOrder;
}

/** Strongly connected components with more than one node, plus self-loops. */
export function stronglyConnected(
  nodes: readonly string[],
  edges: ReadonlyMap<string, readonly string[]>,
): readonly (readonly string[])[] {
  // Kosaraju with iterative DFS: finish order on the graph, then flood
  // the reversed graph in reverse finish order.
  const finishOrder = finishOrderOf(nodes, edges);
  const reversed = new Map<string, string[]>();
  for (const [from, targets] of edges) {
    for (const target of targets) {
      const list = reversed.get(target) ?? [];
      list.push(from);
      reversed.set(target, list);
    }
  }
  const assigned = new Set<string>();
  const groups: string[][] = [];
  for (let i = finishOrder.length - 1; i >= 0; i--) {
    const start = finishOrder[i] ?? "";
    if (start === "" || assigned.has(start)) continue;
    const group: string[] = [];
    const stack = [start];
    assigned.add(start);
    while (stack.length > 0) {
      const node = stack.pop() ?? "";
      group.push(node);
      for (const target of reversed.get(node) ?? []) {
        if (!assigned.has(target)) {
          assigned.add(target);
          stack.push(target);
        }
      }
    }
    groups.push(group);
  }
  return groups.filter(
    (group) =>
      group.length > 1 ||
      (group[0] !== undefined &&
        (edges.get(group[0]) ?? []).includes(group[0])),
  );
}

/** One concrete cycle path inside a group, for display. */
export function sampleCycle(
  group: readonly string[],
  edges: ReadonlyMap<string, readonly string[]>,
): string {
  const members = new Set(group);
  const start = group[0] ?? "";
  const previous = new Map<string, string>();
  const queue: string[] = [start];
  const seen = new Set([start]);
  while (queue.length > 0) {
    const node = queue.shift() ?? "";
    for (const target of edges.get(node) ?? []) {
      if (!members.has(target)) continue;
      if (target === start && node !== start) {
        const path = [node];
        let cursor = node;
        while (cursor !== start) {
          const parent = previous.get(cursor) ?? start;
          path.unshift(parent);
          cursor = parent;
        }
        return [...path, start].join(" -> ");
      }
      if (!seen.has(target)) {
        seen.add(target);
        previous.set(target, node);
        queue.push(target);
      }
    }
  }
  return [...group].sort().join(", ");
}

type Workspace = {
  readonly dir: string;
  readonly exports: Readonly<Record<string, string>>;
};

function readExports(dir: string): Record<string, string> {
  const path = join(dir, "package.json");
  if (!existsSync(path)) return {};
  const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!isRecord(parsed)) return {};
  const rawExports = parsed["exports"];
  if (!isRecord(rawExports)) return {};
  const exports: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawExports)) {
    if (typeof value === "string") exports[key] = value;
  }
  return exports;
}

function workspaceMap(root: string): ReadonlyMap<string, Workspace> {
  const map = new Map<string, Workspace>();
  const packageDirs: string[] = [];
  const collect = (parent: string): void => {
    if (!existsSync(parent)) return;
    for (const entry of readdirSync(parent, { withFileTypes: true })) {
      if (entry.isDirectory()) packageDirs.push(join(parent, entry.name));
    }
  };
  collect(join(root, "apps"));
  collect(join(root, "packages"));
  collect(join(root, "packages", "adapters"));
  for (const dir of packageDirs) {
    const path = join(dir, "package.json");
    if (!existsSync(path)) continue;
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (!isRecord(parsed)) continue;
    const name = parsed["name"];
    if (typeof name === "string" && name !== "") {
      map.set(name, { dir, exports: readExports(dir) });
    }
  }
  return map;
}

function candidates(base: string): readonly string[] {
  const swapped = base.endsWith(".js") ? base.slice(0, -3) : base;
  return [
    base,
    swapped,
    `${swapped}.ts`,
    `${swapped}.tsx`,
    join(swapped, "index.ts"),
    join(swapped, "index.tsx"),
  ];
}

function resolveSpecifier(
  specifier: string,
  fromFile: string,
  workspaces: ReadonlyMap<string, Workspace>,
  fileSet: ReadonlySet<string>,
): string | null {
  const tryCandidates = (base: string): string | null => {
    for (const candidate of candidates(base)) {
      const resolved = resolve(candidate);
      if (fileSet.has(resolved)) return resolved;
    }
    return null;
  };
  if (specifier.startsWith(".")) {
    return tryCandidates(join(dirname(fromFile), specifier));
  }
  const segments = specifier.split("/");
  const name = specifier.startsWith("@")
    ? segments.slice(0, 2).join("/")
    : (segments[0] ?? "");
  const rest = specifier.startsWith("@")
    ? segments.slice(2).join("/")
    : segments.slice(1).join("/");
  const workspace = workspaces.get(name);
  if (workspace === undefined) return null;
  const key = rest === "" ? "." : `./${rest}`;
  const target = workspace.exports[key];
  if (target !== undefined) {
    return tryCandidates(join(workspace.dir, target));
  }
  return tryCandidates(join(workspace.dir, "src", rest));
}

export type CycleGraph = {
  readonly nodes: readonly string[];
  readonly edges: ReadonlyMap<string, readonly string[]>;
};

export function buildGraph(root: string, files: readonly string[]): CycleGraph {
  const absolute = files.map((file) => resolve(root, file));
  const fileSet = new Set(absolute);
  const workspaces = workspaceMap(root);
  const edges = new Map<string, string[]>();
  for (let i = 0; i < files.length; i++) {
    const relativePath = files[i] ?? "";
    const from = absolute[i] ?? "";
    const source = readFileSync(from, "utf8");
    const targets = new Set<string>();
    for (const edge of parseImports(source)) {
      if (edge.kind !== "value" || edge.specifier === "") continue;
      const resolved = resolveSpecifier(
        edge.specifier,
        from,
        workspaces,
        fileSet,
      );
      if (resolved !== null) {
        targets.add(relative(root, resolved).split(sep).join("/"));
      }
    }
    edges.set(relativePath, [...targets].sort());
  }
  return { nodes: files, edges };
}

export function cycleCounts(graph: CycleGraph): Baseline {
  const counts: Record<string, number> = {};
  for (const group of stronglyConnected(graph.nodes, graph.edges)) {
    const key = [...group].sort().join(",");
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, "..");
  const files = listSourceFiles(root, SCAN_DIRS).filter((file) =>
    file.includes("/src/"),
  );
  const graph = buildGraph(root, files);
  const counts = cycleCounts(graph);
  const baselinePath = join(root, BASELINE_RELATIVE);

  if (process.argv.includes("--write")) {
    writeFileSync(baselinePath, serializeBaseline(counts));
    console.log(
      `wrote ${BASELINE_RELATIVE}: ${Object.keys(counts).length} cycle group(s)`,
    );
    process.exit(0);
  }
  if (!existsSync(baselinePath)) {
    console.error(
      `missing ${BASELINE_RELATIVE}; run: bun scripts/check-cycles.ts --write`,
    );
    process.exit(1);
  }
  const baseline = readBaseline(
    readFileSync(baselinePath, "utf8"),
    BASELINE_RELATIVE,
  );
  const { violations, shrunk } = compareBaseline(baseline, counts);
  if (violations.length > 0) {
    console.error("new import cycle group(s):");
    const known = new Set(Object.keys(baseline));
    for (const group of stronglyConnected(graph.nodes, graph.edges)) {
      const key = [...group].sort().join(",");
      if (!known.has(key)) {
        console.error(`- ${sampleCycle(group, graph.edges)}`);
      }
    }
    console.error(
      "\nBreak the cycle (move the shared type or value to a lower module, or drop the barrel import). Record only shrinkage with:",
    );
    console.error("  bun scripts/check-cycles.ts --write");
    process.exit(1);
  }
  console.log(
    `cycles ok (${Object.keys(counts).length} baselined group(s))`,
  );
  if (shrunk.length > 0) {
    console.log(
      `baseline can shrink (${shrunk.length} group(s)); run: bun scripts/check-cycles.ts --write`,
    );
  }
}
