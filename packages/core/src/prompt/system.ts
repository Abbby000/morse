import type { PromptSection, SystemPromptInput } from "./types";

export function orderedSections(
  sections: readonly PromptSection[],
): readonly PromptSection[] {
  return [...sections].sort(
    (a, b) => b.priority - a.priority || a.id.localeCompare(b.id),
  );
}

export function buildSystemPrompt(input: SystemPromptInput): string {
  const parts = [input.base.trim(), input.shellNote.trim()];
  for (const section of orderedSections(input.sections)) {
    const body = section.body.trim();
    if (body === "") continue;
    parts.push(`${section.title.trim()}\n${body}`);
  }
  return parts.filter((part) => part !== "").join("\n\n");
}
