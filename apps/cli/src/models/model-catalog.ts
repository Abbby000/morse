import { spawnSync } from "node:child_process";
import type { ModelSummary } from "@morse/core/model-selection";
import { listModels } from "@morse/adapters-codex";
import type { ConnectBridge, ConnectModelView } from "../connect/bridge";

export const CODEX_MODEL_PREFIX = "codex/";
export const OPENCODE_MODEL_PREFIX = "opencode/";

export type ComposerCatalogBridge = Pick<
  ConnectBridge,
  "agentSelection" | "view" | "addKey"
>;

export type ComposerCatalogDeps = {
  readonly listCodexModels?: () => Promise<readonly ModelSummary[]>;
  readonly openCodeAvailable?: () => boolean;
};

export function codexRef(slug: string): string {
  return `${CODEX_MODEL_PREFIX}${slug.trim()}`;
}

export function codexSlugOf(ref: string): string | null {
  if (!ref.startsWith(CODEX_MODEL_PREFIX)) return null;
  const slug = ref.slice(CODEX_MODEL_PREFIX.length).trim();
  return slug === "" ? null : slug;
}

export function openCodeAvailable(): boolean {
  const options = {
    encoding: "utf8" as const,
    timeout: 5000,
    stdio: "ignore" as const,
    windowsHide: true,
  };
  const status = (): boolean => {
    try {
      return spawnSync("opencode", ["service", "status"], options).status === 0;
    } catch {
      return false;
    }
  };
  if (status()) return true;
  try {
    spawnSync("opencode", ["service", "start"], options);
  } catch {
    return false;
  }
  return status();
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
  if (model.ref.startsWith(OPENCODE_MODEL_PREFIX)) return 2;
  return 3;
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
  const openCode = (deps.openCodeAvailable ?? openCodeAvailable)();
  let view = await bridge.view();
  if (
    openCode &&
    !view.models.some((model) => model.ref.startsWith(OPENCODE_MODEL_PREFIX))
  ) {
    try {
      view = await bridge.addKey({ provider: "opencode", secret: "" });
    } catch {
      view = await bridge.view();
    }
  }
  const connectModels = openCode
    ? view.models
    : view.models.filter(
        (model) => !model.ref.startsWith(OPENCODE_MODEL_PREFIX),
      );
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
