import { expect, test } from "bun:test";
import type { AccountId, CredentialSource } from "@morse/core";
import { MorseError } from "./errors";
import { createRunJournal } from "../events/index";
import { requestWithRetry } from "./request";

function credential(bearer = "a"): CredentialSource {
  return {
    access: async () => ({ bearer, account: "acct" as AccountId }),
    invalidate: async () => {},
  };
}

const output = {
  text: "ok",
  calls: [],
  continuation: [],
  usage: { inputTokens: 1, outputTokens: 2 },
};

test("requestWithRetry retries a transient error and reports usage once", async () => {
  let calls = 0;
  const usages: { inputTokens: number; outputTokens: number }[] = [];
  const result = await requestWithRetry({
    source: credential(),
    signal: new AbortController().signal,
    attempt: createRunJournal(undefined).attempt,
    onUsage: (usage) => usages.push(usage),
    request: async () => {
      calls += 1;
      if (calls === 1) throw new MorseError("provider", "503", 503);
      return output;
    },
  });
  expect(result.text).toBe("ok");
  expect(usages).toEqual([{ inputTokens: 1, outputTokens: 2 }]);
});

test("requestWithRetry invalidates the credential on an auth error", async () => {
  let invalidations = 0;
  let calls = 0;
  const source: CredentialSource = {
    access: async () => ({ bearer: "b", account: "acct" as AccountId }),
    invalidate: async () => {
      invalidations += 1;
    },
  };
  const result = await requestWithRetry({
    source,
    signal: new AbortController().signal,
    attempt: createRunJournal(undefined).attempt,
    request: async () => {
      calls += 1;
      if (calls === 1) throw new MorseError("auth", "expired");
      return output;
    },
  });
  expect(result.text).toBe("ok");
  expect(invalidations).toBe(1);
});

test("requestWithRetry refuses an aborted signal", async () => {
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  let caught: unknown;
  try {
    await requestWithRetry({
      source: credential(),
      signal: controller.signal,
      attempt: createRunJournal(undefined).attempt,
      request: async () => {
        calls += 1;
        return output;
      },
    });
  } catch (error) {
    caught = error;
  }
  expect((caught as MorseError).kind).toBe("cancelled");
  expect(calls).toBe(0);
});
