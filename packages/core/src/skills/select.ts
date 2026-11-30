import type { Skill } from "./types";

/** Selects skills by id in a stable order, dropping unknown ids. */
export function selectSkills(
  skills: readonly Skill[],
  ids: readonly string[],
): readonly Skill[] {
  const wanted = new Set(ids);
  return skills.filter((skill) => wanted.has(skill.id));
}

export function skillInstructions(skills: readonly Skill[]): string {
  return skills.map((skill) => `## ${skill.name}\n${skill.body}`).join("\n\n");
}
