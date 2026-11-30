import type { Skill, SkillId } from "./types";

export function skillId(value: string): SkillId | null {
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(value)) return null;
  return value as SkillId;
}

function field(lines: readonly string[], name: string): string {
  const prefix = `${name}:`;
  for (const line of lines) {
    if (line.startsWith(prefix)) return line.slice(prefix.length).trim();
  }
  return "";
}

/** Parses a small frontmatter format at the host boundary. */
export function parseSkill(raw: string): Skill {
  const normalized = raw.replace(/\r\n?/g, "\n").trim();
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(normalized);
  if (match === null) throw new Error("skill needs frontmatter");
  const header = (match[1] ?? "").split("\n");
  const id = skillId(field(header, "id"));
  const name = field(header, "name");
  const description = field(header, "description");
  if (id === null) throw new Error("skill needs a valid id");
  if (name === "") throw new Error("skill needs a name");
  const tools = field(header, "tools")
    .split(",")
    .map((tool) => tool.trim())
    .filter((tool) => tool !== "");
  return { id, name, description, body: (match[2] ?? "").trim(), tools };
}
