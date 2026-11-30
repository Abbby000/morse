import { Box, Text, useWindowSize } from "ink";
import stringWidth from "string-width";
import type { ReactNode } from "react";
import {
  GLYPH,
  parseMarkdown,
  toneColor,
  type Line,
  type MarkdownBlock,
  type Span,
  type TableAlign,
} from "@morse/ui";
import { useTheme } from "../theme";
import { clipCell, fitColumnWidths } from "./table-width";

/**
 * Renders the shared markdown blocks with terminal styles.
 *
 * Streaming frames use the same parser with open constructs closed at EOF, so
 * a completed frame converges on the strict render without leaking markers.
 */
export function Markdown({
  text,
  streaming = false,
}: {
  text: string;
  streaming?: boolean;
}): ReactNode {
  return (
    <Box flexDirection="column">
      {parseMarkdown(text, { streaming }).map((block, index) => (
        <BlockView key={blockKey(block, index)} block={block} />
      ))}
    </Box>
  );
}

function blockKey(block: MarkdownBlock, index: number): string {
  return `${index}:${block.kind}`;
}

function BlockView({ block }: { block: MarkdownBlock }): ReactNode {
  const theme = useTheme();
  const { columns } = useWindowSize();

  switch (block.kind) {
    case "heading":
      return (
        <Text bold color={theme.color.accent.hex}>
          <SpanText spans={block.line} />
        </Text>
      );
    case "paragraph":
      return (
        <Box flexDirection="column">
          {block.lines.map((line, index) => (
            <Text key={index} color={theme.color.text.hex}>
              <SpanText spans={line} />
            </Text>
          ))}
        </Box>
      );
    case "code":
      return (
        <Box flexDirection="column" paddingX={1} marginY={0}>
          {block.lines.map((line, index) => (
            <Text key={index} color={theme.color.text.hex}>
              {line === "" ? " " : line}
            </Text>
          ))}
        </Box>
      );
    case "list": {
      const start = block.orderedStart ?? 1;
      return (
        <Box flexDirection="column">
          {block.items.map((item, index) => (
            <Text key={index} color={theme.color.text.hex}>
              <Text color={theme.color.textFaint.hex}>
                {block.ordered ? `${start + index}.` : GLYPH.separator}
              </Text>{" "}
              <SpanText spans={item} />
            </Text>
          ))}
        </Box>
      );
    }
    case "quote":
      return (
        <Box flexDirection="column" paddingLeft={2}>
          {block.lines.map((line, index) => (
            <Text key={index} color={theme.color.textMuted.hex} italic>
              <SpanText spans={line} />
            </Text>
          ))}
        </Box>
      );
    case "rule":
      return (
        <Text color={theme.color.border.hex}>
          {GLYPH.rule.repeat(Math.max(1, columns))}
        </Text>
      );
    case "table":
      return <TableView block={block} />;
    default: {
      const exhaustive: never = block;
      return exhaustive;
    }
  }
}

function TableView({
  block,
}: {
  block: Extract<MarkdownBlock, { kind: "table" }>;
}): ReactNode {
  const theme = useTheme();
  const { columns } = useWindowSize();
  const widths = fitColumnWidths(columnWidths(block), Math.max(8, columns - 2));
  const renderRow = (cells: readonly Line[], key: number, header: boolean) => (
    <Text
      key={key}
      color={header ? theme.color.accent.hex : theme.color.text.hex}
    >
      {cells.map((cell, col) => (
        <Text key={col} bold={header}>
          {col === 0 ? "" : ` ${GLYPH.separator} `}
          <SpanText
            spans={clipCell(
              padCell(cell, widths[col] ?? 0, block.align[col] ?? null),
              widths[col] ?? 0,
            )}
          />
        </Text>
      ))}
    </Text>
  );

  return (
    <Box flexDirection="column">
      {renderRow(block.header, 0, true)}
      <Text color={theme.color.border.hex}>
        {widths.map((w) => "-".repeat(w)).join(` ${GLYPH.separator} `)}
      </Text>
      {block.rows.map((row, index) => renderRow(row, index + 1, false))}
    </Box>
  );
}

function columnWidths(
  block: Extract<MarkdownBlock, { kind: "table" }>,
): number[] {
  const cols = block.align.length;
  const widths = Array.from({ length: cols }, () => 1);
  const consider = (cells: readonly Line[]): void => {
    for (let col = 0; col < cols; col += 1) {
      const len = visibleLength(cells[col] ?? []);
      widths[col] = Math.max(widths[col] ?? 1, len);
    }
  };
  consider(block.header);
  for (const row of block.rows) consider(row);
  return widths;
}

const ANSI =
  /(?:\u001b\][^\u0007]*(?:\u0007|\u001b\\)|\u001b\[[0-9;?]*[A-Za-z])/g;

function plain(text: string): string {
  return text.replace(ANSI, "");
}

function visibleLength(spans: readonly Span[]): number {
  const text = spanParts(spans)
    .map((part) => `${part.span.text}${part.suffix}`)
    .join("");
  return stringWidth(plain(text));
}

function spanParts(
  spans: readonly Span[],
): Array<{ span: Span; suffix: string }> {
  const parts: Array<{ span: Span; suffix: string }> = [];
  let index = 0;
  while (index < spans.length) {
    const span = spans[index] ?? { text: "" };
    if (span.href !== undefined && !span.image) {
      let end = index + 1;
      while (
        end < spans.length &&
        spans[end]?.href === span.href &&
        !spans[end]?.image
      ) {
        end += 1;
      }
      const last = spans[end - 1] ?? span;
      const suffix = last.text === last.href ? "" : ` (${span.href})`;
      for (let cursor = index; cursor < end; cursor += 1) {
        parts.push({
          span: spans[cursor] ?? { text: "" },
          suffix: cursor === end - 1 ? suffix : "",
        });
      }
      index = end;
      continue;
    }
    parts.push({
      span,
      suffix: span.image ? ` (${span.href ?? ""})` : "",
    });
    index += 1;
  }
  return parts;
}

function padCell(cell: Line, width: number, align: TableAlign): Line {
  const extra = Math.max(0, width - visibleLength(cell));
  if (extra === 0) return cell;
  const padding = { text: " ".repeat(extra) };
  if (align === "right") return [padding, ...cell];
  if (align === "center") {
    const left = Math.floor(extra / 2);
    return [
      { text: " ".repeat(left) },
      ...cell,
      { text: " ".repeat(extra - left) },
    ];
  }
  return [...cell, padding];
}

function SpanText({ spans }: { spans: readonly Span[] }): ReactNode {
  const theme = useTheme();
  return (
    <>
      {spanParts(spans).map((part, index) =>
        renderSpan(part.span, theme, index, part.suffix),
      )}
    </>
  );
}

function renderSpan(
  span: Span,
  theme: ReturnType<typeof useTheme>,
  key: number,
  suffix: string,
): ReactNode {
  return (
    <Text
      key={key}
      color={toneColor(span.tone, theme).hex}
      bold={span.bold}
      dimColor={span.dim}
      italic={span.italic}
      strikethrough={span.strikethrough}
      underline={span.href !== undefined || span.image}
    >
      {plain(span.text)}
      {plain(suffix)}
    </Text>
  );
}
