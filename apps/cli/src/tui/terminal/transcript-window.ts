import { logoRows } from "../logo";
import { selectTranscript } from "../state/state";
import type { AppState, TranscriptItem } from "../types";
import {
  transcriptCapacity,
  transcriptLines,
  windowTranscript,
  type TranscriptWindow,
} from "./viewport";

export type ShellTranscriptWindow = TranscriptWindow<TranscriptItem> & {
  /** The header scrolls out of view once the transcript fills the pane. */
  readonly showHeader: boolean;
};

/** Items the renderer can show, with hidden reasoning removed. */
export function visibleTranscriptItems(
  state: AppState,
): readonly TranscriptItem[] {
  const visible = (item: TranscriptItem): boolean =>
    item.kind !== "reasoning" || state.ui.showReasoning;
  return [
    ...selectTranscript(state).filter(visible),
    ...state.live.filter(visible),
  ];
}

/** RunStatus renders the gap plus one row once a run has started. */
function phaseRows(state: AppState): number {
  return state.run.phase === "idle" ? 0 : 2;
}

/**
 * The transcript slice for one frame. Older turns stay visible until capacity
 * forces them out. The header and composer are fixed chrome above and below
 * this slice, so they never decide which conversation items survive.
 */
export function transcriptWindowFor(
  state: AppState,
  rows: number,
  columns = 80,
): ShellTranscriptWindow {
  const capacity = transcriptCapacity(rows, phaseRows(state));
  const window = windowTranscript(
    visibleTranscriptItems(state),
    transcriptLines,
    capacity,
    state.viewport.offset,
  );
  const used = window.items.reduce(
    (sum, item) => sum + transcriptLines(item),
    0,
  );
  const headerRows = logoRows(columns, rows).length + 1;
  return { ...window, showHeader: used + headerRows <= capacity };
}
