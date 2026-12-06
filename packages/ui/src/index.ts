export { CSS_PREFIX, cssVariables } from "./theme/css";
export {
  blendContextColor,
  contextBarColor,
  contextBarHoverText,
  contextBarLabel,
  contextBarWidth,
  defaultContextBreakpoints,
  fmtContextTokens,
  fmtPct5,
  usagePercentage,
  type ColorBreakpoint,
} from "./layout/context-bar";
export {
  progressBarCells,
  progressBarText,
  PROGRESS_FULL,
  PROGRESS_PARTIALS,
  type ProgressCell,
  type ProgressCellKind,
} from "./layout/progress-bar";
export {
  todoEmptyMessage,
  todoPaneHeight,
  visibleTodos,
  type TodoItem,
  type TodoStatus,
} from "./layout/todo";
export {
  creditBarBand,
  creditBarText,
  usageWarning,
  type CreditBand,
  type UsagePeriod,
  type UsageWarning,
  type UsageWarningInput,
} from "./layout/credit-bar";
export {
  computeRail,
  railWidth,
  tickText,
  RAIL_WIDTH,
  MIN_TERMINAL_WIDTH,
  MIN_TURNS,
  type RailViewport,
  type TimelineRail as TimelineRailGeometry, // typed-ok: re-export alias under its public name
} from "./layout/timeline";
export {
  branchLabel,
  displayPath,
  formatCount,
  formatDuration,
  formatTokenColumn,
  formatTokens,
  formatTurnTokens,
  truncate,
  truncateToWidth,
} from "./layout/format";
export {
  GLYPH,
  GLYPHS,
  SPINNER_FRAMES,
  glyphWidth,
  isSingleCellGlyph,
  type GlyphSpec,
  type SpinnerFrame,
} from "./theme/glyphs";
export {
  inline,
  parseMarkdown,
  parseMarkdownStreaming,
  type MarkdownBlock,
  type MarkdownParseOptions,
  type TableAlign,
} from "./layout/text";
export {
  ANSI,
  DARK,
  LIGHT,
  THEMES,
  THEME_MODES,
  bg256,
  contrastRatio,
  fg256,
  isThemeMode,
  paintRole,
  relativeLuminance,
  resolveTheme,
  type Theme,
  type ThemeColor,
  type ThemeMode,
  type ThemeRole,
} from "./theme/theme";
export {
  TONE_ROLE,
  lineText,
  plain,
  toneColor,
  toneRole,
  type Line,
  type Span,
  type Tone,
} from "./theme/tones";
export * from "./tools";
