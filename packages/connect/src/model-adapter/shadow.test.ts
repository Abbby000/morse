import { describe, expect, test } from "bun:test";
import type { AccountId, TurnRequest } from "@morse/core";
import { resolveProvider } from "../connections/registry";
import type { StableRoute } from "./types";
import { createShadowRouter, summarizeRoute } from "./shadow";

const definition = resolveProvider("openai");

function route(externalId: string): StableRoute {
  return {
    definition,
    model: {
      externalId,
      displayName: externalId,
      contextWindow: 128000,
      reasoningLevels: [],
      priority: 1,
      supportedInApi: true,
    },
    externalId,
    secret: `secret-${externalId}`,
  };
}

function request(): TurnRequest {
  return {
    history: [],
    model: { slug: "test-model" },
    effort: "default",
    summaries: false,
    tools: [],
    instructions: "",
    cacheKey: "cache",
    bearer: "bearer",
    account: "acct" as AccountId,
    signal: new AbortController().signal,
    onDelta: () => {},
  };
}

describe("shadow routing", () => {
  test("records the candidate pick without applying it", () => {
    const incumbent = route("incumbent-model");
    let candidateCalls = 0;
    const router = createShadowRouter({
      incumbent: () => incumbent,
      candidate: () => {
        candidateCalls += 1;
        return route("candidate-model");
      },
      enabled: true,
    });

    const picked = router.select(request());

    expect(picked).toBe(incumbent);
    expect(candidateCalls).toBe(1);
    expect(router.picks()).toEqual([
      {
        candidate: { provider: "openai", model: "candidate-model" },
        executed: { provider: "openai", model: "incumbent-model" },
      },
    ]);
  });

  test("the off switch restores the default and stops the experiment", () => {
    let candidateCalls = 0;
    const router = createShadowRouter({
      incumbent: () => route("incumbent-model"),
      candidate: () => {
        candidateCalls += 1;
        return route("candidate-model");
      },
      enabled: true,
    });
    router.select(request());
    expect(candidateCalls).toBe(1);

    router.setEnabled(false);
    const picked = router.select(request());

    expect(picked?.model.externalId).toBe("incumbent-model");
    expect(candidateCalls).toBe(1);
    expect(router.picks()).toHaveLength(1);
    expect(router.enabled()).toBe(false);
  });

  test("starts off by default", () => {
    const router = createShadowRouter({
      incumbent: () => null,
      candidate: () => route("candidate-model"),
    });

    expect(router.enabled()).toBe(false);
    expect(router.select(request())).toBeNull();
    expect(router.picks()).toEqual([]);
  });

  test("a throwing candidate cannot break the real run", () => {
    const incumbent = route("incumbent-model");
    const router = createShadowRouter({
      incumbent: () => incumbent,
      candidate: () => {
        throw new Error("catalog down");
      },
      enabled: true,
    });

    expect(router.select(request())).toBe(incumbent);
    expect(router.picks()).toEqual([
      {
        candidate: null,
        executed: { provider: "openai", model: "incumbent-model" },
        candidateError: "catalog down",
      },
    ]);
  });

  test("the logged summary never carries the secret", () => {
    const summary = summarizeRoute(route("m"));

    expect(JSON.stringify(summary)).not.toContain("secret-m");
  });
});
