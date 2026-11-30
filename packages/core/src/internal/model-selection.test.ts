import { expect, test } from "bun:test";
import { MorseError } from "./errors";
import {
  contextBudget,
  pickDefault,
  resolveModel,
  type ModelInfo,
} from "./model-selection";

function model(slug: string, overrides: Partial<ModelInfo> = {}): ModelInfo {
  return {
    slug,
    displayName: slug,
    contextWindow: overrides.contextWindow ?? 272000,
    autoCompactTokenLimit: overrides.autoCompactTokenLimit ?? null,
    baseInstructions: "",
    reasoningLevels: [],
    priority: overrides.priority ?? 0,
    supportedInApi: overrides.supportedInApi ?? true,
  };
}

test("pickDefault returns the general model with the highest priority", () => {
  const catalog = [
    model("general-a", { priority: 1 }),
    model("review-x", { supportedInApi: true, priority: 99 }),
    model("general-b", { priority: 5 }),
  ];
  expect(pickDefault(catalog).slug).toBe("general-b");
});

test("pickDefault throws when no model is available", () => {
  for (const catalog of [
    [],
    [model("only-review", { supportedInApi: true })],
    [model("not-for-api", { supportedInApi: false })],
  ]) {
    expect(() => pickDefault(catalog)).toThrow(MorseError);
  }
});

test("resolveModel trims whitespace around the requested slug", () => {
  const catalog = [model("luna"), model("solar")];
  expect(resolveModel(catalog, "  luna  ").slug).toBe("luna");
});

test("contextBudget never exceeds the window for a negative headroom", () => {
  const catalog = [model("luna", { contextWindow: 1000 })];
  expect(contextBudget(catalog[0]!, -500)).toBe(1000);
});

test("resolveModel prefers the exact slug over higher-priority substrings", () => {
  const catalog = [
    model("gpt-5", { priority: 1 }),
    model("gpt-5-mini", { priority: 9 }),
  ];
  expect(resolveModel(catalog, "gpt-5").slug).toBe("gpt-5");
});

test("resolveModel picks the highest-priority general substring match", () => {
  const catalog = [
    model("luna", { priority: 0 }),
    model("luna-fast", { priority: 5 }),
  ];
  expect(resolveModel(catalog, "lun").slug).toBe("luna-fast");
});

test("resolveModel falls back to the first match when all are review models", () => {
  const catalog = [model("v1-review", { supportedInApi: true })];
  expect(resolveModel(catalog, "v1").slug).toBe("v1-review");
});

test("resolveModel throws a provider MorseError for an unknown slug", () => {
  try {
    resolveModel([model("a"), model("b")], "missing");
    throw new Error("expected resolveModel to throw");
  } catch (error) {
    expect(error).toBeInstanceOf(MorseError);
    expect((error as MorseError).kind).toBe("provider");
    expect((error as MorseError).message).toContain("missing");
  }
});

test("contextBudget honours the advertised auto-compact limit", () => {
  expect(contextBudget(model("m", { autoCompactTokenLimit: 12000 }))).toBe(
    12000,
  );
});

test("contextBudget subtracts the smaller of the headroom or 10% by default", () => {
  expect(contextBudget(model("m", { contextWindow: 272000 }))).toBe(264000);
  expect(contextBudget(model("small", { contextWindow: 5000 }))).toBe(4500);
  expect(contextBudget(model("zero", { contextWindow: 0 }))).toBe(0);
});

test("contextBudget uses an explicit headroom override", () => {
  expect(contextBudget(model("m", { contextWindow: 272000 }), 3000)).toBe(
    269000,
  );
});
