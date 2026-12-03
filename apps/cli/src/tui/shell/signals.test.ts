import { expect, test } from "bun:test";
import {
  installTerminationSignals,
  terminateTui,
  type TerminationSignal,
} from "./signals";

function fakeHost() {
  const listeners = new Map<string, Set<() => void>>();
  return {
    on: (event: string, listener: () => void) => {
      const set = listeners.get(event) ?? new Set<() => void>();
      set.add(listener);
      listeners.set(event, set);
    },
    off: (event: string, listener: () => void) => {
      listeners.get(event)?.delete(listener);
    },
    emit: (event: string) => {
      for (const listener of [...(listeners.get(event) ?? [])]) listener();
    },
    count: (event: string) => listeners.get(event)?.size ?? 0,
  };
}

test("installs handlers for both termination signals", () => {
  const host = fakeHost();
  installTerminationSignals(host, () => {});
  expect(host.count("SIGTERM")).toBe(1);
  expect(host.count("SIGHUP")).toBe(1);
});

test("reports which signal fired", () => {
  const host = fakeHost();
  const seen: TerminationSignal[] = [];
  installTerminationSignals(host, (signal) => seen.push(signal));
  host.emit("SIGTERM");
  host.emit("SIGHUP");
  expect(seen).toEqual(["SIGTERM", "SIGHUP"]);
});

test("unsubscribe removes both handlers", () => {
  const host = fakeHost();
  const seen: TerminationSignal[] = [];
  const stop = installTerminationSignals(host, (signal) => seen.push(signal));
  stop();
  expect(host.count("SIGTERM")).toBe(0);
  expect(host.count("SIGHUP")).toBe(0);
  host.emit("SIGTERM");
  host.emit("SIGHUP");
  expect(seen).toEqual([]);
});

test("termination aborts the active run then exits", () => {
  const order: string[] = [];
  const abort = {
    current: {
      abort: () => order.push("abort"),
    } as unknown as AbortController,
  };
  terminateTui(abort, () => order.push("exit"));
  expect(order).toEqual(["abort", "exit"]);
});

test("termination still exits when no run is active", () => {
  const order: string[] = [];
  terminateTui({ current: null }, () => order.push("exit"));
  expect(order).toEqual(["exit"]);
});
