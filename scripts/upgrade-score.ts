import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

type Category =
  "interface" | "architecture" | "interaction" | "flows" | "rendering";

type Status = "baseline" | "done" | "open";

type Patch = {
  readonly id: string;
  readonly category: Category;
  readonly title: string;
  readonly evidence: string;
  readonly status: Status;
};

const categories: readonly Category[] = [
  "interface",
  "architecture",
  "interaction",
  "flows",
  "rendering",
];

const root = resolve(import.meta.dir, "..");
const scorePath = resolve(root, "docs/upgrade-scorecard.tsv");
const docPath = resolve(root, "docs/upgrade-scorecard.md");

function parse(lines: readonly string[]): Patch[] {
  return lines
    .filter((line) => line.trim() !== "" && !line.startsWith("#"))
    .map((line) => {
      const [id, category, title, evidence, status] = line.split("\t");
      return {
        id: id?.trim() ?? "",
        category: category?.trim() as Category,
        title: title?.trim() ?? "",
        evidence: evidence?.trim() ?? "",
        status: status?.trim() as Status,
      };
    });
}

function load(): Patch[] {
  return parse(readFileSync(scorePath, "utf8").split(/\r?\n/).slice(1));
}

function evidencePath(file: string): string {
  const candidates = [file];
  if (file.startsWith("apps/cli/")) {
    candidates.push(file.replace("apps/cli/", "packages/cli/"));
  } else if (file.startsWith("packages/cli/")) {
    candidates.push(file.replace("packages/cli/", "apps/cli/"));
  } else if (file.startsWith("apps/server/")) {
    candidates.push(file.replace("apps/server/", "packages/server/"));
  } else if (file.startsWith("packages/server/")) {
    candidates.push(file.replace("packages/server/", "apps/server/"));
  }
  for (const candidate of candidates) {
    try {
      readFileSync(resolve(root, candidate));
      return candidate;
    } catch {
      continue;
    }
  }
  return file;
}

function checkEvidence(patch: Patch): string[] {
  const failures: string[] = [];
  if (patch.status === "open") return failures;
  if (patch.evidence === "") {
    failures.push(`${patch.id}: done without evidence`);
    return failures;
  }
  for (const pointer of patch.evidence.split(";")) {
    const [file, symbol] = pointer.trim().split("::");
    if (file === undefined || file === "") {
      failures.push(`${patch.id}: empty evidence path`);
      continue;
    }
    const found = evidencePath(file);
    let text: string;
    try {
      text = readFileSync(resolve(root, found), "utf8");
    } catch {
      failures.push(`${patch.id}: missing ${file}`);
      continue;
    }
    if (symbol !== undefined && symbol !== "" && !text.includes(symbol)) {
      failures.push(`${patch.id}: ${file} lacks ${symbol}`);
    }
  }
  return failures;
}

function renderMarkdown(patches: readonly Patch[]): string {
  const lines: string[] = [
    "# Upgrade scorecard",
    "",
    "The target is 30 evidenced patches in each of five areas. `scripts/upgrade-score.ts` is the single source of truth; edit `docs/upgrade-scorecard.tsv`, then rerun it with `--write`.",
    "",
    "A row marked `done` must point at a file that exists. A `::symbol` suffix must appear in that file. The score is `2.1 + 2.4 * done / 150`, so 150 evidenced patches reach 4.5. The number is arithmetic over evidence, not a subjective review.",
    "",
  ];
  for (const category of categories) {
    const rows = patches.filter((patch) => patch.category === category);
    const done = rows.filter((patch) => patch.status === "done").length;
    const base = rows.filter((patch) => patch.status === "baseline").length;
    lines.push(`## ${category} (${done} new, ${base} baseline)`, "");
    lines.push("| ID | Patch | Evidence | Status |");
    lines.push("| -- | ----- | -------- | ------ |");
    for (const patch of rows) {
      lines.push(
        `| ${patch.id} | ${patch.title} | \`${patch.evidence}\` | ${patch.status} |`,
      );
    }
    lines.push("");
  }
  return lines.join("\n");
}

function main(): void {
  const patches = load();
  const failures: string[] = [];
  const seen = new Set<string>();

  for (const patch of patches) {
    if (!categories.includes(patch.category)) {
      failures.push(`${patch.id}: unknown category ${patch.category}`);
    }
    if (
      patch.status !== "done" &&
      patch.status !== "baseline" &&
      patch.status !== "open"
    ) {
      failures.push(`${patch.id}: unknown status ${patch.status}`);
    }
    if (seen.has(patch.id)) failures.push(`${patch.id}: duplicate id`);
    seen.add(patch.id);
    failures.push(...checkEvidence(patch));
  }

  for (const category of categories) {
    const count = patches.filter((patch) => patch.category === category).length;
    if (count < 30) {
      failures.push(`${category}: ${count} rows, expected at least 30`);
    }
  }

  const done = patches.filter((patch) => patch.status === "done").length;
  const baseline = patches.filter(
    (patch) => patch.status === "baseline",
  ).length;
  const score = 2.1 + (2.4 * done) / 150;

  if (process.argv.includes("--write")) {
    writeFileSync(docPath, renderMarkdown(patches));
    console.log(`wrote ${docPath}`);
  }

  for (const category of categories) {
    const rows = patches.filter((patch) => patch.category === category);
    const count = rows.filter((patch) => patch.status === "done").length;
    const base = rows.filter((patch) => patch.status === "baseline").length;
    console.log(
      `${category.padEnd(12)} ${String(count).padStart(2)} new / ${String(base).padStart(2)} baseline`,
    );
  }
  console.log(
    `score        ${score.toFixed(1)} (${done} new / ${baseline} baseline / 150 target)`,
  );

  if (failures.length > 0) {
    console.log("");
    for (const failure of failures) console.log(`FAIL ${failure}`);
    process.exit(1);
  }
  console.log("scorecard OK");
}

main();
