import type { ConnectBridge, ConnectView } from "../connect/bridge";
import { codexSlugOf, OPENCODE_MODEL_PREFIX } from "./model-catalog";

export type ComposerSelectionBridge = Pick<
  ConnectBridge,
  "addKey" | "setEffort" | "use" | "useCodexModel" | "view"
>;

export function composerModelSlug(
  selection: {
    readonly backend: "codex" | "connect";
    readonly modelRef: string | null;
  },
  fallback?: string,
): string | undefined {
  if (selection.backend === "connect") return selection.modelRef ?? fallback;
  const slug = codexSlugOf(selection.modelRef ?? "");
  return slug ?? fallback;
}

export async function selectComposerModel(
  bridge: ComposerSelectionBridge,
  ref: string,
  effort?: string,
): Promise<ConnectView> {
  let view: ConnectView;
  if (codexSlugOf(ref) === null) {
    view = await useConnectModel(bridge, ref);
  } else if (bridge.useCodexModel !== undefined) {
    view = await bridge.useCodexModel(ref);
  } else {
    throw new Error("this host cannot select a Codex model");
  }
  if (effort === undefined) return view;
  return bridge.setEffort(effort);
}

async function useConnectModel(
  bridge: ComposerSelectionBridge,
  ref: string,
): Promise<ConnectView> {
  if (ref.startsWith(OPENCODE_MODEL_PREFIX)) {
    await bridge.addKey({ provider: "opencode", secret: "" });
  }
  return bridge.use(ref);
}
