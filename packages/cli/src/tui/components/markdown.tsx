import { Box, Text, useWindowSize } from "ink";
import type { ReactNode } from "react";
import {
  GLYPH,
  parseMarkdown,
  toneColor,
  type MarkdownBlock,
  type Span,
} from "@morse/ui";
import { useTheme } from "../theme";

/** Renders the shared markdown blocks with terminal styles. */
export function Markdown({ text }: { text: string }): ReactNode {
  return (
    <Box flexDirection="column">
      {parseMarkdown(text).map((block, index) => (
        <BlockView key={index} block={block} />
      ))}
    </Box>
  );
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
        <Box
          flexDirection="column"
          backgroundColor={theme.color.codeBg.hex}
          paddingX={1}
          marginY={0}
        >
          {block.lines.map((line, index) => (
            <Text key={index} color={theme.color.text.hex}>
              {line === "" ? " " : line}
            </Text>
          ))}
        </Box>
      );
    case "list":
      return (
        <Box flexDirection="column">
          {block.items.map((item, index) => (
            <Text key={index} color={theme.color.text.hex}>
              <Text color={theme.color.textFaint.hex}>
                {block.ordered ? `${index + 1}.` : GLYPH.separator}
              </Text>{" "}
              <SpanText spans={item} />
            </Text>
          ))}
        </Box>
      );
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
    default: {
      const exhaustive: never = block;
      return exhaustive;
    }
  }
}

function SpanText({ spans }: { spans: readonly Span[] }): ReactNode {
  const theme = useTheme();
  return (
    <>
      {spans.map((span, index) => (
        <Text
          key={index}
          color={toneColor(span.tone, theme).hex}
          bold={span.bold}
          dimColor={span.dim}
          italic={span.italic}
          backgroundColor={
            span.tone === "code" ? theme.color.codeBg.hex : undefined
          }
        >
          {span.text}
        </Text>
      ))}
    </>
  );
}
