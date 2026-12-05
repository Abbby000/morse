import { expect, test } from "bun:test";
import { buildSystemPrompt, orderedSections } from "./";

test("sections are ordered by priority then id", () => {
  const result = orderedSections([
    { id: "b", title: "B", body: "b", priority: 1 },
    { id: "a", title: "A", body: "a", priority: 2 },
    { id: "c", title: "C", body: "c", priority: 2 },
  ]);
  expect(result.map((section) => section.id)).toEqual(["a", "c", "b"]);
});

test("the prompt joins base, shell note, and non-empty sections", () => {
  const out = buildSystemPrompt({
    base: "You are morse.",
    shellNote: "Use bash syntax.",
    sections: [
      { id: "skills", title: "Skills", body: "Review first.", priority: 2 },
      { id: "empty", title: "Empty", body: "", priority: 1 },
    ],
  });
  expect(out).toBe(
    "You are morse.\n\nUse bash syntax.\n\nSkills\nReview first.",
  );
});
