import { byPriority } from "../internal/priority";
import type { PromptSection, SystemPromptInput } from "./types";

export function orderedSections(
  sections: readonly PromptSection[],
): readonly PromptSection[] {
  return [...sections].sort(byPriority);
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
