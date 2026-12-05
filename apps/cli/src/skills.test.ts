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
