/**
 * CommonMark-safe markdown into renderer-neutral blocks and spans.
 *
 * A terminal maps a span to ANSI, a browser to a CSS class. Nothing here
 * knows which one is asking. The parser is pure and total: any string parses
 * without throwing, and a `streaming` frame never emits a half-open marker as
 * literal text while a construct is still being typed.
 */
export { parseMarkdown, parseMarkdownStreaming } from "./markdown/block";
export { inline } from "./markdown/inline";
export type {
  MarkdownBlock,
  MarkdownParseOptions,
  TableAlign,
} from "./markdown/types";
