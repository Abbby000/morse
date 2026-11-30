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
    const raw = await readFile(join(directory, name), "utf8");
    skills.push(parseSkill(raw));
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
