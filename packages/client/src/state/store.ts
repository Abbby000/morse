import type { SessionEvent, SessionEndpoint, Unsubscribe } from "../contract";
import {
  initialClientState,
  reduceClientState,
  type ClientState,
} from "./reducer";

export type ClientStore = {
  getState(): ClientState;
  dispatch(event: SessionEvent): ClientState;
  subscribe(listener: (state: ClientState) => void): Unsubscribe;
  attach(endpoint: SessionEndpoint, fromSeq?: number): Unsubscribe;
};

export function createClientStore(
  initialState: ClientState = initialClientState(),
): ClientStore {
  let state = initialState;
  const listeners = new Set<(state: ClientState) => void>();

  function dispatch(event: SessionEvent): ClientState {
    const next = reduceClientState(state, event);
    if (next === state) return state;
    state = next;
    for (const listener of listeners) listener(state);
    return state;
  }

  return {
    getState(): ClientState {
      return state;
    },
    dispatch,
    subscribe(listener: (state: ClientState) => void): Unsubscribe {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    attach(endpoint: SessionEndpoint, fromSeq?: number): Unsubscribe {
      return endpoint.subscribe(fromSeq ?? state.lastSeq, dispatch);
    },
  };
}
