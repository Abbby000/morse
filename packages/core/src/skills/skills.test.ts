import { expect, test } from "bun:test";
import { createSkillRegistry, parseSkill, skillId } from "./";

const raw = `---
id: code-review
name: Code review
description: Review a change before shipping
tools: read, search
---

Check the diff and name each defect.`;

test("parseSkill reads frontmatter and body", () => {
  const skill = parseSkill(raw);
  expect(String(skill.id)).toBe("code-review");
  expect(skill.name).toBe("Code review");
  expect(skill.tools).toEqual(["read", "search"]);
  expect(skill.body).toContain("Check the diff");
});

test("parseSkill rejects text without frontmatter", () => {
  expect(() => parseSkill("just text")).toThrow("frontmatter");
});

test("skillId rejects names with spaces and uppercase", () => {
  expect(skillId("Good Skill")).toBeNull();
  expect(skillId("good-skill")).not.toBeNull();
});

test("a registry rejects duplicate ids and selects by id", () => {
  const first = parseSkill(raw);
  const registry = createSkillRegistry([first]);
  expect(registry.select(["code-review"])).toEqual([first]);
  expect(() => createSkillRegistry([first, first])).toThrow(
    "duplicate skill id",
  );
});
