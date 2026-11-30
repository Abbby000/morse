import { skillId } from "./parse";
import type { Skill, SkillRegistry } from "./types";

export function createSkillRegistry(skills: readonly Skill[]): SkillRegistry {
  const byId = new Map<string, Skill>();
  for (const skill of skills) {
    if (byId.has(skill.id)) throw new Error(`duplicate skill id "${skill.id}"`);
    byId.set(skill.id, skill);
  }
  const all = [...byId.values()];
  return {
    get: (id) => {
      const parsed = typeof id === "string" ? skillId(id) : id;
      return parsed === null ? undefined : byId.get(parsed);
    },
    list: () => all,
    select: (ids) => {
      const picked: Skill[] = [];
      for (const id of ids) {
        const skill = typeof id === "string" ? byId.get(id) : byId.get(id);
        if (skill !== undefined && !picked.includes(skill)) picked.push(skill);
      }
      return picked;
    },
  };
}
