export type SequencedEvent<T> = {
  readonly seq: number;
  readonly event: T;
};

export type EventListener<T> = (sequenced: SequencedEvent<T>) => void;

export type EventLog<T> = {
  append(event: T): SequencedEvent<T>;
  /** Buffered events with `seq > sinceSeq`, in append order. */
  replay(sinceSeq: number): SequencedEvent<T>[];
  subscribe(listener: EventListener<T>): () => void;
};

/**
 * In-memory sequenced event buffer. Sequence numbers start at 1 and rise
 * strictly with each append, mirroring the session handler's `seq` contract.
 */
export function createEventLog<T>(): EventLog<T> {
  const buffered: SequencedEvent<T>[] = [];
  const listeners = new Set<EventListener<T>>();
  let lastSeq = 0;

  return {
    append(event) {
      lastSeq += 1;
      const sequenced: SequencedEvent<T> = { seq: lastSeq, event };
      buffered.push(sequenced);
      for (const listener of [...listeners]) listener(sequenced);
      return sequenced;
    },
    replay(sinceSeq) {
      return buffered.filter((sequenced) => sequenced.seq > sinceSeq);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
