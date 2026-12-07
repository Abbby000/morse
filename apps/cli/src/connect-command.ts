import type {
  ConnectModelView,
  ConnectProviderView,
  ConnectView,
} from "./connect/bridge";

export const CONNECT_HELP =
  "/connect wizard · login chatgpt [secret] · add <provider> [key] · status · providers · keys · key <id> · remove <id> · refresh [provider] · models [provider] · use <provider/model|codex> · effort <low|medium|high|none> · export <id> · import <json> · help";

export type ConnectCommand =
  | { kind: "open"; provider?: string; secret?: string; label?: string }
  | { kind: "login"; secret?: string }
  | { kind: "status" }
  | { kind: "providers" }
  | { kind: "keys" }
  | { kind: "selectKey"; id: string }
  | { kind: "removeKey"; id: string }
  | { kind: "refresh"; provider?: string }
  | { kind: "models"; provider?: string }
  | { kind: "use"; ref: string }
  | { kind: "effort"; effort: string | undefined }
  | { kind: "export"; id: string }
  | { kind: "import"; ref: string }
  | { kind: "help" }
  | { kind: "error"; message: string };

export function parseConnectCommand(raw: string): ConnectCommand {
  const words = raw.trim().split(/\s+/).filter(Boolean);
  if (words[0] !== "/connect") {
    return { kind: "error", message: `expected ${CONNECT_HELP}` };
  }
  const action = words[1];
  if (action === undefined) return { kind: "open" };
  const args = words.slice(2);

  switch (action) {
    case "login": {
      if (args.length > 1) return usage();
      return { kind: "login", secret: args[0] };
    }
    case "status":
      return args.length === 0 ? { kind: "status" } : usage();
    case "providers":
      return args.length === 0 ? { kind: "providers" } : usage();
    case "keys":
      return args.length === 0 ? { kind: "keys" } : usage();
    case "help":
      return args.length === 0 ? { kind: "help" } : usage();
    case "add": {
      const provider = args[0];
      if (provider === undefined) return { kind: "open" };
      if (args.length === 1) return { kind: "open", provider };
      const secret = args[1];
      if (secret === undefined || secret.trim() === "") return usage();
      return {
        kind: "open",
        provider,
        secret,
        label: args.slice(2).join(" "),
      };
    }
    case "key": {
      const id = args[0];
      return id === undefined || args.length !== 1
        ? usage()
        : { kind: "selectKey", id };
    }
    case "remove": {
      const id = args[0];
      return id === undefined || args.length !== 1
        ? usage()
        : { kind: "removeKey", id };
    }
    case "refresh":
      return args.length <= 1
        ? { kind: "refresh", provider: args[0] }
        : usage();
    case "models":
      return args.length <= 1 ? { kind: "models", provider: args[0] } : usage();
    case "use": {
      const ref = args[0];
      return ref === undefined || args.length !== 1
        ? usage()
        : { kind: "use", ref };
    }
    case "effort": {
      const effort = args[0];
      if (args.length > 1) return usage();
      if (
        effort !== undefined &&
        effort !== "low" &&
        effort !== "medium" &&
        effort !== "high" &&
        effort !== "none"
      ) {
        return {
          kind: "error",
          message: "/connect effort expects low, medium, high, or none",
        };
      }
      return { kind: "effort", effort };
    }
    case "export": {
      const id = args[0];
      return id === undefined || args.length !== 1
        ? usage()
        : { kind: "export", id };
    }
    case "import": {
      const ref = args.join(" ").trim();
      return ref === ""
        ? {
            kind: "error",
            message: "/connect import expects a credential ref JSON object",
          }
        : { kind: "import", ref };
    }
    default:
      return usage();
  }
}

function usage(): ConnectCommand {
  return { kind: "error", message: CONNECT_HELP };
}

export function formatConnectStatus(view: ConnectView): string {
  return [
    `backend ${view.backend}`,
    `model ${view.activeModelLabel ?? "none"}`,
    `key ${view.activeKeyId ?? "none"}`,
    `${view.keys.length} keys`,
    `${view.models.length} models`,
  ].join(" · ");
}

export function formatConnectKeys(view: ConnectView): string {
  if (view.keys.length === 0)
    return "no stored keys · add one with /connect add <provider>";
  return view.keys
    .map(
      (key) =>
        `${key.id} ${key.providerId} ${key.label} ${key.masked}${key.disabled ? " disabled" : ""}`,
    )
    .join("\n");
}

export function formatConnectModels(
  view: ConnectView,
  provider?: string,
): string {
  const models = view.models.filter(
    (model) => provider === undefined || model.providerId === provider,
  );
  if (models.length === 0) {
    return provider === undefined
      ? "no cached models · run /connect refresh"
      : `no cached models for ${provider} · run /connect refresh ${provider}`;
  }
  return models
    .map(
      (model) =>
        `${model.active ? "*" : " "} ${model.ref} ${model.displayName}`,
    )
    .join("\n");
}

export function formatConnectProviders(
  providers: readonly ConnectProviderView[],
): string {
  return providers
    .map(
      (provider) => `${provider.id} ${provider.label} ${provider.keyHelpUrl}`,
    )
    .join("\n");
}

export function modelListForProvider(
  view: ConnectView,
  providerId: string,
): readonly ConnectModelView[] {
  return view.models.filter((model) => model.providerId === providerId);
}
