import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseSkill, selectSkills, type Skill } from "@morse/core/skills";

/** Loads repo-local skill files. A missing directory means no skills. */
export async function loadCliSkills(cwd: string): Promise<readonly Skill[]> {
  const directory = join(cwd, ".morse", "skills");
  let names: string[];
  try {
    names = await readdir(directory);
  } catch {
    return [];
  }
  const skills: Skill[] = [];
  for (const name of names.filter((entry) => entry.endsWith(".md")).sort()) {
    const path = join(directory, name);
    try {
      skills.push(parseSkill(await readFile(path, "utf8")));
    } catch (error) {
      process.stderr.write(
        `warning: skipping skill ${path}: ${error instanceof Error ? error.message : String(error)}\n`,
      );
    }
  }
  return skills;
}

/** Enables all loaded skills, or only the ids listed by the host. */
export function selectCliSkills(
  skills: readonly Skill[],
  enabled?: readonly string[],
): readonly Skill[] {
  const ids =
    enabled === undefined
      ? skills.map((skill) => String(skill.id))
      : enabled.map((id) => id.trim()).filter((id) => id !== "");
  return selectSkills(skills, ids);
}
