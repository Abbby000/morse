import type { ModelSummary } from "@morse/core/model-selection";
import { listModels } from "@morse/adapters-codex";
import type { ConnectBridge, ConnectModelView } from "../connect/bridge";

export const CODEX_MODEL_PREFIX = "codex/";

export type ComposerCatalogBridge = Pick<
  ConnectBridge,
  "agentSelection" | "view" | "addKey"
>;

export type ComposerCatalogDeps = {
  readonly listCodexModels?: () => Promise<readonly ModelSummary[]>;
};

export function codexRef(slug: string): string {
  return `${CODEX_MODEL_PREFIX}${slug.trim()}`;
}

export function codexSlugOf(ref: string): string | null {
  if (!ref.startsWith(CODEX_MODEL_PREFIX)) return null;
  const slug = ref.slice(CODEX_MODEL_PREFIX.length).trim();
  return slug === "" ? null : slug;
}

export function toCodexModels(
  models: readonly ModelSummary[],
  activeRef: string | null,
): readonly ConnectModelView[] {
  return models
    .filter((model) => model.slug.trim() !== "")
    .map((model) => {
      const ref = codexRef(model.slug);
      return {
        ref,
        providerId: "codex",
        displayName: model.displayName,
        contextWindow: model.contextWindow,
        reasoningLevels: model.reasoningLevels,
        active: activeRef === ref,
      };
    });
}

function rank(model: ConnectModelView): number {
  if (model.active) return 0;
  if (model.providerId === "codex") return 1;
  return 2;
}

export function mergeComposerModels(
  ...groups: readonly (readonly ConnectModelView[])[]
): readonly ConnectModelView[] {
  const byRef = new Map<string, ConnectModelView>();
  const order = new Map<string, number>();
  let index = 0;
  for (const group of groups) {
    for (const model of group) {
      if (byRef.has(model.ref)) continue;
      byRef.set(model.ref, model);
      order.set(model.ref, index++);
    }
  }
  return [...byRef.values()].sort((left, right) => {
    const byRank = rank(left) - rank(right);
    return byRank === 0
      ? (order.get(left.ref) ?? 0) - (order.get(right.ref) ?? 0)
      : byRank;
  });
}

export async function loadComposerModels(
  bridge: ComposerCatalogBridge,
  deps: ComposerCatalogDeps = {},
): Promise<readonly ConnectModelView[]> {
  const view = await bridge.view();
  const connectModels = view.models;
  const selection = bridge.agentSelection();
  let codexModels: readonly ConnectModelView[] = [];
  try {
    const models = await (deps.listCodexModels ?? listModels)();
    codexModels = toCodexModels(models, selection.modelRef);
  } catch {
    codexModels = [];
  }
  return mergeComposerModels(codexModels, connectModels);
}
