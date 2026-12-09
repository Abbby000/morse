import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadCliSkills, selectCliSkills } from "./skills";

const dirs: string[] = [];

async function workspace(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "morse-skills-"));
  dirs.push(dir);
  return dir;
}

async function skillDir(root: string): Promise<string> {
  const dir = join(root, ".morse", "skills");
  await mkdir(dir, { recursive: true });
  return dir;
}

afterEach(async () => {
  for (const dir of dirs.splice(0))
    await rm(dir, { recursive: true, force: true });
});

const skill = `---
id: review
name: Review
description: Review a change
---

Read the diff first.`;

test("a missing skill directory loads no skills", async () => {
  expect(await loadCliSkills(await workspace())).toEqual([]);
});

test("repo-local skill files are parsed in filename order", async () => {
  const root = await workspace();
  const dir = join(root, ".morse", "skills");
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, "b-review.md"),
    skill.replace("id: review", "id: review-b"),
  );
  await writeFile(join(dir, "a-review.md"), skill);
  const loaded = await loadCliSkills(root);
  expect(loaded.map((entry) => String(entry.id))).toEqual([
    "review",
    "review-b",
  ]);
  expect(
    selectCliSkills(loaded, ["review-b"]).map((entry) => String(entry.id)),
  ).toEqual(["review-b"]);
  expect(selectCliSkills(loaded).map((entry) => String(entry.id))).toEqual([
    "review",
    "review-b",
  ]);
});

test("a malformed skill file is skipped instead of failing the load", async () => {
  const root = await workspace();
  const dir = join(root, ".morse", "skills");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "a-broken.md"), "no frontmatter here");
  await mkdir(join(dir, "b-unreadable.md"));
  await writeFile(join(dir, "c-review.md"), skill);
  const loaded = await loadCliSkills(root);
  expect(loaded.map((entry) => String(entry.id))).toEqual(["review"]);
});

test("an empty skill directory loads no skills", async () => {
  const root = await workspace();
  await skillDir(root);
  expect(await loadCliSkills(root)).toEqual([]);
});

test("a skills path that is a file loads no skills", async () => {
  const root = await workspace();
  await mkdir(join(root, ".morse"), { recursive: true });
  await writeFile(join(root, ".morse", "skills"), skill);
  expect(await loadCliSkills(root)).toEqual([]);
});

test("entries without a lowercase .md suffix are ignored", async () => {
  const root = await workspace();
  const dir = await skillDir(root);
  await writeFile(join(dir, "a-review.txt"), skill);
  await writeFile(join(dir, "b-review.markdown"), skill);
  await writeFile(join(dir, "c-review.MD"), skill);
  await writeFile(join(dir, "d-review"), skill);
  expect(await loadCliSkills(root)).toEqual([]);
});

test("unterminated frontmatter, a missing or invalid id, and a missing name are skipped", async () => {
  const root = await workspace();
  const dir = await skillDir(root);
  await writeFile(
    join(dir, "a-unterminated.md"),
    "---\nid: review\nname: Review\n",
  );
  await writeFile(join(dir, "b-empty.md"), "");
  await writeFile(
    join(dir, "c-missing-id.md"),
    "---\nname: Review\ndescription: Review a change\n---\n\nBody.",
  );
  await writeFile(
    join(dir, "d-invalid-id.md"),
    skill.replace("id: review", "id: Bad Skill"),
  );
  await writeFile(
    join(dir, "e-missing-name.md"),
    "---\nid: no-name\ndescription: Review a change\n---\n\nBody.",
  );
  await writeFile(join(dir, "f-review.md"), skill);
  const loaded = await loadCliSkills(root);
  expect(loaded.map((entry) => String(entry.id))).toEqual(["review"]);
});

test("a skipped skill warns on stderr and the load continues", async () => {
  const root = await workspace();
  const dir = await skillDir(root);
  await writeFile(join(dir, "a-broken.md"), "no frontmatter here");
  await writeFile(join(dir, "b-review.md"), skill);
  const original = process.stderr.write.bind(process.stderr);
  let warned = "";
  process.stderr.write = ((chunk: string) => {
    warned += chunk;
    return true;
  }) as typeof process.stderr.write;
  let loaded: Awaited<ReturnType<typeof loadCliSkills>>;
  try {
    loaded = await loadCliSkills(root);
  } finally {
    process.stderr.write = original;
  }
  expect(loaded.map((entry) => String(entry.id))).toEqual(["review"]);
  expect(warned).toContain(
    `warning: skipping skill ${join(dir, "a-broken.md")}:`,
  );
});

test("duplicate ids and names are kept in filename order", async () => {
  const root = await workspace();
  const dir = await skillDir(root);
  await writeFile(join(dir, "a-review.md"), skill);
  await writeFile(
    join(dir, "b-review.md"),
    skill.replace("Read the diff first.", "Again."),
  );
  await writeFile(
    join(dir, "c-other.md"),
    skill.replace("id: review", "id: other"),
  );
  const loaded = await loadCliSkills(root);
  expect(loaded.map((entry) => String(entry.id))).toEqual([
    "review",
    "review",
    "other",
  ]);
  expect(selectCliSkills(loaded, ["review"]).length).toBe(2);
  expect(
    selectCliSkills(loaded, ["other"]).map((entry) => String(entry.id)),
  ).toEqual(["other"]);
});

test("selection follows loaded order and drops unknown, blank, and repeated ids", async () => {
  const root = await workspace();
  const dir = await skillDir(root);
  await writeFile(
    join(dir, "b-review.md"),
    skill.replace("id: review", "id: review-b"),
  );
  await writeFile(join(dir, "a-review.md"), skill);
  const loaded = await loadCliSkills(root);
  const ids = (enabled?: readonly string[]) =>
    selectCliSkills(loaded, enabled).map((entry) => String(entry.id));
  expect(ids(["review-b", "review"])).toEqual(["review", "review-b"]);
  expect(ids(["unknown"])).toEqual([]);
  expect(ids(["unknown", "review"])).toEqual(["review"]);
  expect(ids([])).toEqual([]);
  expect(ids([" review ", "", "   "])).toEqual(["review"]);
  expect(ids(["review", "review"])).toEqual(["review"]);
});
