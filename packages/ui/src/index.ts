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
  THEME_SET_IDS,
  THEME_SETS,
  bg256,
  contrastRatio,
  fg256,
  isThemeMode,
  isThemeSetId,
  paintRole,
  relativeLuminance,
  resolveTheme,
  type Theme,
  type ThemeColor,
  type ThemeMode,
  type ThemeRole,
  type ThemeSetId,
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
export {
  COLORBLIND_DARK,
  COLORBLIND_LIGHT,
  COLORBLIND_THEMES,
} from "./themes/colorblind";
export {
  HIGH_CONTRAST_DARK,
  HIGH_CONTRAST_LIGHT,
  HIGH_CONTRAST_THEMES,
} from "./themes/high-contrast";
export {
  REDUCED_MOTION_MEDIA_QUERY,
  REDUCED_MOTION_TOKEN,
  isReducedMotion,
  labelAttributes,
  labelledByAttributes,
  liveRegionAttributes,
  progressbarAttributes,
  spinnerFrameAt,
  streamingLiveRegionAttributes,
  type LiveRegionAttributes,
  type LiveRegionPoliteness,
  type MotionPreference,
  type ProgressbarAttributes,
} from "./a11y";
export { enMessages, type MessageCatalog, type MessageKey } from "./i18n/en";
export * from "./tools";
