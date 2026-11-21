import { Text } from "ink";
import type { ReactNode } from "react";
import { THEME } from "../theme";

export type MarkdownLine = {
  kind: "heading" | "code" | "text";
  content: ReactNode;
};

export function formatMarkdown(text: string): MarkdownLine[] {
  const out: MarkdownLine[] = [];
  let inCode = false;
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    if (raw.startsWith("```")) {
      inCode = !inCode;
      out.push({ kind: "code", content: raw || "```" });
      continue;
    }
    if (inCode) {
      out.push({ kind: "code", content: raw || " " });
      continue;
    }
    const heading = /^#{1,6}\s+(.+)$/.exec(raw);
    if (heading) {
      out.push({ kind: "heading", content: heading[1] ?? "" });
      continue;
    }
    out.push({ kind: "text", content: inline(raw) });
  }
  return out;
}

function inline(text: string): ReactNode {
  const parts: ReactNode[] = [];
  const pattern = /`([^`]+)`|\*\*([^*]+)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    if (match[1] !== undefined)
      parts.push(<Text color={THEME.accent.ink}>{match[1]}</Text>);
    else if (match[2] !== undefined) parts.push(<Text bold>{match[2]}</Text>);
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts.length === 1 ? (parts[0] ?? "") : parts;
}
