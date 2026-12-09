import type { SessionRequest, SessionResponse } from "@morse/protocol";
import type {
  ClientOptions,
  SessionEvent,
  ClientSurface,
  SessionEndpoint,
  Unsubscribe,
} from "./contract";
import type { ClientState } from "./state/reducer";
import { createClientStore, type ClientStore } from "./state/store";

export type MorseClient = {
  readonly endpoint: SessionEndpoint;
  readonly store: ClientStore;
  request(request: SessionRequest): Promise<SessionResponse>;
  subscribe(
    fromSeq: number,
    onEvent: (event: SessionEvent) => void,
  ): Unsubscribe;
  mount(
    surface: ClientSurface<ClientState>,
    options?: ClientOptions,
  ): Promise<void>;
  teardown(): Promise<void>;
};

export function createMorseClient(endpoint: SessionEndpoint): MorseClient {
  const store = createClientStore();
  let activeSurface: ClientSurface<ClientState> | null = null;
  let detachEndpoint: Unsubscribe | null = null;
  let detachSurface: Unsubscribe | null = null;

  async function teardown(): Promise<void> {
    detachEndpoint?.();
    detachEndpoint = null;
    detachSurface?.();
    detachSurface = null;
    const surface = activeSurface;
    activeSurface = null;
    if (surface !== null) await surface.teardown();
  }

  async function mount(
    surface: ClientSurface<ClientState>,
    options?: ClientOptions,
  ): Promise<void> {
    if (activeSurface !== null) await teardown();
    activeSurface = surface;
    await surface.mount(endpoint, options ?? {});
    detachSurface = store.subscribe((state) => {
      surface.render(state);
    });
    surface.render(store.getState());
    detachEndpoint = store.attach(endpoint, options?.fromSeq);
  }

  return {
    endpoint,
    store,
    request(request: SessionRequest): Promise<SessionResponse> {
      return endpoint.request(request);
    },
    subscribe(
      fromSeq: number,
      onEvent: (event: SessionEvent) => void,
    ): Unsubscribe {
      return endpoint.subscribe(fromSeq, onEvent);
    },
    mount,
    teardown,
  };
}
