import type { ClientState, ViewItem } from "./reducer";

export function selectItems(state: ClientState): readonly ViewItem[] {
  return state.order.flatMap((id) => {
    const item = state.itemsById[id];
    return item === undefined ? [] : [item];
  });
}

export function selectLastSeq(state: ClientState): number {
  return state.lastSeq;
}

export function selectItem(
  state: ClientState,
  itemId: string,
): ViewItem | undefined {
  return state.itemsById[itemId];
}
