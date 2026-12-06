/**
 * Markdown into renderer-neutral blocks and spans.
 *
 * A terminal maps a span to an ANSI color, a browser maps the same span to a
 * CSS class. Nothing here knows which one is asking.
 *
 * The implementation lives in `../markdown`; this module keeps the original
 * `parseMarkdown` / `inline` entry points stable.
 */
export {
  inline,
  parseMarkdown,
  parseMarkdownStreaming,
  type MarkdownBlock,
  type MarkdownParseOptions,
  type TableAlign,
} from "../markdown";
