import { expect, test } from "bun:test";
import { buildSystemPrompt } from "../prompt";
import { parseSkill } from "./parse";
import { skillInstructions } from "./select";

test("a enabled skill body reaches the system prompt", () => {
  const skill = parseSkill(`---
id: review
name: Review
description: Review a change
---

Read the diff first.`);
  const prompt = buildSystemPrompt({
    base: "You are morse.",
    shellNote: "Use bash.",
    sections: [
      {
        id: "skills",
        title: "Skills",
        body: skillInstructions([skill]),
        priority: 2,
      },
    ],
  });
  expect(prompt).toContain("## Review");
  expect(prompt).toContain("Read the diff first.");
});
