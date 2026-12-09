import { expect, test } from "bun:test";
import {
  formatCrash,
  installCrashHandlers,
  installTerminationSignals,
  terminateTui,
  type TerminationSignal,
} from "./signals";

function fakeHost() {
  const listeners = new Map<string, Set<(value?: unknown) => void>>();
  return {
    on: (event: string, listener: (value?: unknown) => void) => {
      const set = listeners.get(event) ?? new Set<(value?: unknown) => void>();
      set.add(listener);
      listeners.set(event, set);
    },
    off: (event: string, listener: (value?: unknown) => void) => {
      listeners.get(event)?.delete(listener);
    },
    emit: (event: string, value?: unknown) => {
      for (const listener of [...(listeners.get(event) ?? [])]) listener(value);
    },
    count: (event: string) => listeners.get(event)?.size ?? 0,
  };
}

test("installs handlers for all termination signals", () => {
  const host = fakeHost();
  installTerminationSignals(host, () => {});
  expect(host.count("SIGINT")).toBe(1);
  expect(host.count("SIGTERM")).toBe(1);
  expect(host.count("SIGHUP")).toBe(1);
});

test("reports which signal fired", () => {
  const host = fakeHost();
  const seen: TerminationSignal[] = [];
  installTerminationSignals(host, (signal) => seen.push(signal));
  host.emit("SIGINT");
  host.emit("SIGTERM");
  host.emit("SIGHUP");
  expect(seen).toEqual(["SIGINT", "SIGTERM", "SIGHUP"]);
});

test("unsubscribe removes all handlers", () => {
  const host = fakeHost();
  const seen: TerminationSignal[] = [];
  const stop = installTerminationSignals(host, (signal) => seen.push(signal));
  stop();
  expect(host.count("SIGINT")).toBe(0);
  expect(host.count("SIGTERM")).toBe(0);
  expect(host.count("SIGHUP")).toBe(0);
  host.emit("SIGINT");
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

test("crash handlers receive uncaught errors and unhandled rejections", () => {
  const host = fakeHost();
  const seen: unknown[] = [];
  installCrashHandlers(host, (error) => seen.push(error));
  expect(host.count("uncaughtException")).toBe(1);
  expect(host.count("unhandledRejection")).toBe(1);
  const boom = new Error("boom");
  host.emit("uncaughtException", boom);
  host.emit("unhandledRejection", "late failure");
  expect(seen).toEqual([boom, "late failure"]);
});

test("crash unsubscribe removes both handlers", () => {
  const host = fakeHost();
  const seen: unknown[] = [];
  const stop = installCrashHandlers(host, (error) => seen.push(error));
  stop();
  expect(host.count("uncaughtException")).toBe(0);
  expect(host.count("unhandledRejection")).toBe(0);
  host.emit("uncaughtException", new Error("boom"));
  expect(seen).toEqual([]);
});

test("crash formatting keeps the stack for errors and the value otherwise", () => {
  const error = new Error("boom");
  expect(formatCrash(error)).toContain("boom");
  expect(formatCrash(error)).toContain("signals.test");
  expect(formatCrash("plain failure")).toBe("plain failure");
  expect(formatCrash(undefined)).toBe("undefined");
});

test("idle SIGINT reaches the same exit path as termination", () => {
  const host = fakeHost();
  const order: string[] = [];
  installTerminationSignals(host, () =>
    terminateTui({ current: null }, () => order.push("exit")),
  );
  host.emit("SIGINT");
  expect(order).toEqual(["exit"]);
});
