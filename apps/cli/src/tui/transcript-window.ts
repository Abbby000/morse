import { selectTranscript } from "./state";
import type { AppState, TranscriptItem } from "./types";
import {
  transcriptCapacity,
  transcriptLines,
  windowTranscript,
  type TranscriptWindow,
} from "./viewport";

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

function phaseRows(state: AppState): number {
  return state.run.phase === "idle" || state.run.phase === "completed" ? 0 : 1;
}

/**
 * The transcript slice for one frame. Older turns stay visible until capacity
 * forces them out. The header and composer are fixed chrome above and below
 * this slice, so they never decide which conversation items survive.
 */
export function transcriptWindowFor(
  state: AppState,
  rows: number,
): TranscriptWindow<TranscriptItem> {
  return windowTranscript(
    visibleTranscriptItems(state),
    transcriptLines,
    transcriptCapacity(rows, phaseRows(state)),
    state.viewport.offset,
  );
}
