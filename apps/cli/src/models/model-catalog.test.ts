import { expect, test } from "bun:test";
import type { ConnectModelView, ConnectView } from "../connect/bridge";
import {
  codexRef,
  loadComposerModels,
  mergeComposerModels,
  toCodexModels,
} from "./model-catalog";
import { selectComposerModel } from "./model-selection";

function view(models: readonly ConnectModelView[]): ConnectView {
  return {
    backend: "codex",
    activeModelRef: null,
    activeModelLabel: null,
    activeKeyId: null,
    effort: null,
    keys: [],
    models,
  };
}

test("loadComposerModels includes Codex and connect models", async () => {
  const models = await loadComposerModels(
    {
      agentSelection: () => ({
        backend: "codex",
        modelRef: "codex/gpt-5-codex",
        keyId: null,
        effort: null,
        updatedAt: 1,
      }),
      view: async () =>
        view([
          {
            ref: "openrouter/gpt-test",
            providerId: "openrouter",
            displayName: "GPT Test",
            contextWindow: 8192,
            reasoningLevels: [],
            active: false,
          },
        ]),
      addKey: async () => view([]),
    },
    {
      listCodexModels: async () => [
        {
          slug: "gpt-5-codex",
          displayName: "GPT-5 Codex",
          contextWindow: 272000,
          reasoningLevels: ["low", "medium", "high"],
        },
      ],
    },
  );

  expect(models.map((model) => model.ref)).toEqual([
    "codex/gpt-5-codex",
    "openrouter/gpt-test",
  ]);
  expect(models[0]?.active).toBe(true);
});

test("selectComposerModel routes Codex refs through useCodexModel", async () => {
  const calls: string[] = [];
  const selected = await selectComposerModel(
    {
      addKey: async () => {
        calls.push("addKey");
        return view([]);
      },
      setEffort: async (effort) => {
        calls.push(`effort:${effort ?? "none"}`);
        return view([]);
      },
      use: async (ref) => {
        calls.push(`use:${ref}`);
        return view([]);
      },
      useCodexModel: async (ref) => {
        calls.push(`useCodexModel:${ref}`);
        return view([]);
      },
      view: async () => view([]),
    },
    codexRef("gpt-5-codex"),
    "high",
  );

  expect(calls).toEqual(["useCodexModel:codex/gpt-5-codex", "effort:high"]);
  expect(selected.backend).toBe("codex");
});

test("mergeComposerModels keeps first-seen order within rank", () => {
  const merged = mergeComposerModels(
    toCodexModels(
      [
        {
          slug: "a",
          displayName: "A",
          contextWindow: 1,
          reasoningLevels: [],
        },
      ],
      null,
    ),
    [
      {
        ref: "openrouter/gpt-test",
        providerId: "openrouter",
        displayName: "GPT Test",
        contextWindow: 1,
        reasoningLevels: [],
        active: false,
      },
    ],
  );
  expect(merged.map((model) => model.ref)).toEqual([
    "codex/a",
    "openrouter/gpt-test",
  ]);
});
