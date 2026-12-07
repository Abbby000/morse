import { Box, Text } from "ink";
import stringWidth from "string-width";
import type { ReactNode } from "react";
import { GLYPH } from "@morse/ui/glyphs";
import type { Theme } from "@morse/ui/theme";
import { highlightCode, type CodeTone } from "./code-highlight";
import {
  parseMarkdown,
  type MarkdownBlock,
  type TableAlign,
} from "@morse/ui/text";
import { toneColor, type Line, type Span } from "@morse/ui/tones";
import { useContentWidth } from "../terminal/content-width";
import { useTheme } from "../theme";
import { clipCell, fitColumnWidths } from "./table-width";

function codeToneColor(tone: CodeTone, theme: Theme): string {
  switch (tone) {
    case "keyword":
      return theme.color.accent.hex;
    case "string":
      return theme.color.success.hex;
    case "comment":
      return theme.color.textFaint.hex;
    case "number":
      return theme.color.warning.hex;
    case "type":
      return theme.color.info.hex;
    case "plain":
      return theme.color.text.hex;
  }
}

/**
 * Renders the shared markdown blocks with terminal styles.
 *
 * Streaming keeps one stable text node per source line. Blank lines become a
 * single spacer row, so paragraphs and blocks stay separated while tokens land
 * without remounting earlier lines.
 */
export function Markdown({
  text,
  streaming = false,
}: {
  text: string;
  streaming?: boolean;
}): ReactNode {
  if (streaming) return <StreamingMarkdown text={text} />;
  const blocks = parseMarkdown(text);
  return (
    <Box flexDirection="column">
      {blocks.map((block, index) => (
        <Box
          key={blockKey(block, index)}
          flexDirection="column"
          marginBottom={index === blocks.length - 1 ? 0 : 1}
        >
          <BlockView block={block} />
        </Box>
      ))}
    </Box>
  );
}

type StreamingRow = {
  readonly key: number;
  readonly spacer: boolean;
  readonly spans: readonly Span[];
  readonly heading: boolean;
};

function StreamingMarkdown({ text }: { readonly text: string }): ReactNode {
  const theme = useTheme();
  const columns = useContentWidth();
  const rows = streamingRows(text, Math.max(1, columns));
  return (
    <Box flexDirection="column">
      {rows.map((row) =>
        row.spacer ? (
          <Text key={row.key}> </Text>
        ) : (
          <Text key={row.key}>
            {row.spans.map((span, index) => (
              <StreamSpan
                key={index}
                span={span}
                theme={theme}
                heading={row.heading}
              />
            ))}
          </Text>
        ),
      )}
    </Box>
  );
}

function StreamSpan({
  span,
  theme,
  heading,
}: {
  readonly span: Span;
  readonly theme: Theme;
  readonly heading: boolean;
}): ReactNode {
  return (
    <Text
      color={
        span.tone === undefined
          ? heading
            ? theme.color.accent.hex
            : theme.color.text.hex
          : toneColor(span.tone, theme).hex
      }
      bold={span.bold ?? heading}
      dimColor={span.dim}
      italic={span.italic}
      strikethrough={span.strikethrough}
      underline={span.href !== undefined || span.image}
    >
      {plain(span.text)}
    </Text>
  );
}

function streamingRows(text: string, columns: number): StreamingRow[] {
  const source = text.replace(/\r\n/g, "\n").split("\n");
  const rows: StreamingRow[] = [];
  let fence: string | null = null;
  for (let index = 0; index < source.length; index += 1) {
    const line = source[index] ?? "";
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker !== undefined) {
      const kind = marker[0] ?? "`";
      if (fence === null) {
        fence = kind;
        continue;
      }
      if (kind === fence) {
        fence = null;
        continue;
      }
    }
    if (line.trim() === "") {
      if (fence !== null) {
        rows.push({
          key: index,
          spacer: false,
          spans: [{ text: " " }],
          heading: false,
        });
      } else if (rows.length > 0 && rows[rows.length - 1]?.spacer !== true) {
        rows.push({ key: index, spacer: true, spans: [], heading: false });
      }
      continue;
    }
    if (fence !== null) {
      rows.push({
        key: index,
        spacer: false,
        spans: [{ text: line }],
        heading: false,
      });
      continue;
    }
    const classified = classifyStreamLine(line, columns);
    rows.push({
      key: index,
      spacer: false,
      spans: classified.spans,
      heading: classified.heading,
    });
  }
  while (rows.length > 0 && rows[rows.length - 1]?.spacer === true) rows.pop();
  return rows;
}

function classifyStreamLine(
  line: string,
  columns: number,
): { readonly spans: readonly Span[]; readonly heading: boolean } {
  const heading = /^ {0,3}#{1,6}[ \t]+(.*)$/.exec(line);
  if (heading !== null) {
    return { spans: streamingSpans(heading[1] ?? ""), heading: true };
  }
  const unordered = /^ {0,3}[-*+][ \t]+(.*)$/.exec(line);
  if (unordered !== null) {
    const contentSpans = streamingSpans(unordered[1] ?? "");
    const spans: Span[] = [{ text: `${GLYPH.bullet} ` }];
    for (const span of contentSpans) {
      spans.push(span);
    }
    return { spans, heading: false };
  }
  const ordered = /^ {0,3}(\d{1,9})[.)][ \t]+(.*)$/.exec(line);
  if (ordered !== null) {
    const start = ordered[1] ?? "1";
    const contentSpans = streamingSpans(ordered[2] ?? "");
    const spans: Span[] = [{ text: `${start}. ` }];
    for (const span of contentSpans) {
      spans.push(span);
    }
    return { spans, heading: false };
  }
  const quote = /^ {0,3}>[ \t]?(.*)$/.exec(line);
  if (quote !== null) {
    return {
      spans: [
        { text: `${GLYPH.quoteBar} ` },
        ...streamingSpans(quote[1] ?? ""),
      ],
      heading: false,
    };
  }
  if (/^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(line)) {
    void columns;
    return {
      spans: [{ text: GLYPH.rule.repeat(3) }],
      heading: false,
    };
  }
  return { spans: streamingSpans(line), heading: false };
}

function streamingSpans(content: string): readonly Span[] {
  if (content === "") return [];
  const blocks = parseMarkdown(content, { streaming: true });
  const first = blocks[0];
  const line = first === undefined ? undefined : firstLineOf(first);
  return line ?? [];
}

function firstLineOf(block: MarkdownBlock): Line | undefined {
  switch (block.kind) {
    case "heading":
      return block.line;
    case "paragraph":
    case "quote":
      return block.lines[0];
    case "list":
      return block.items[0];
    case "code":
    case "rule":
    case "table":
      return undefined;
  }
}

function blockKey(block: MarkdownBlock, index: number): string {
  return `${index}:${block.kind}`;
}

function BlockView({ block }: { block: MarkdownBlock }): ReactNode {
  const theme = useTheme();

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
            <Text key={index}>
              {line === ""
                ? " "
                : highlightCode(line, block.language).map((token, part) => (
                    <Text key={part} color={codeToneColor(token.tone, theme)}>
                      {token.text}
                    </Text>
                  ))}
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
                {block.ordered ? `${start + index}.` : GLYPH.bullet}
              </Text>{" "}
              <SpanText spans={item} />
            </Text>
          ))}
        </Box>
      );
    }
    case "quote":
      return (
        <Box flexDirection="column">
          {block.lines.map((line, index) => (
            <Text key={index} color={theme.color.textMuted.hex} italic>
              <Text color={theme.color.textFaint.hex}>
                {`${GLYPH.quoteBar} `}
              </Text>
              <SpanText spans={line} />
            </Text>
          ))}
        </Box>
      );
    case "rule":
      return <Text color={theme.color.border.hex}>{GLYPH.rule.repeat(3)}</Text>;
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
  const columns = useContentWidth();
  const widths = fitColumnWidths(columnWidths(block), Math.max(8, columns - 2));
  const borderRow = (left: string, mid: string, right: string, key: number) => (
    <Text key={key} color={theme.color.border.hex}>
      {`${left}${widths.map((w) => GLYPH.rule.repeat(w + 2)).join(mid)}${right}`}
    </Text>
  );
  const renderRow = (cells: readonly Line[], key: number, header: boolean) => (
    <Text
      key={key}
      color={header ? theme.color.accent.hex : theme.color.text.hex}
    >
      {cells.map((cell, col) => (
        <Text key={col} bold={header}>
          <Text color={theme.color.border.hex}>{`${GLYPH.quoteBar} `}</Text>
          <SpanText
            spans={clipCell(
              padCell(cell, widths[col] ?? 0, block.align[col] ?? null),
              widths[col] ?? 0,
            )}
          />
          {col === cells.length - 1 ? (
            <Text color={theme.color.border.hex}>{" │"}</Text>
          ) : (
            " "
          )}
        </Text>
      ))}
    </Text>
  );

  return (
    <Box flexDirection="column">
      {borderRow("┌", "┬", "┐", -3)}
      {renderRow(block.header, 0, true)}
      {borderRow("├", "┼", "┤", -2)}
      {block.rows.map((row, index) => (
        <Box key={index} flexDirection="column">
          {index === 0 ? null : borderRow("├", "┼", "┤", -(index + 10))}
          {renderRow(row, index + 1, false)}
        </Box>
      ))}
      {borderRow("└", "┴", "┘", -1)}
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
