import type { ProviderId } from "@morse/core";
import {
  CONNECT_PROVIDER_IDS,
  isConnectProviderId,
  providerIdOf,
  type ConnectProviderId,
} from "../domain";
import type { ProviderDefinition } from "../protocols/types";

const DEFINITIONS: readonly ProviderDefinition[] = [
  {
    id: providerIdOf("chatgpt"),
    label: "ChatGPT",
    protocol: "openai-chat",
    auth: "bearer",
    baseUrl: "https://api.openai.com/v1",
    modelsPath: "/models",
    chatPath: "/chat/completions",
    aliases: ["chatgpt", "gpt account", "openai account"],
    keyHelpUrl: "https://platform.openai.com/account/api-keys",
  },
  {
    id: providerIdOf("google"),
    label: "Google Gemini",
    protocol: "gemini-generate-content",
    auth: "google-api-key",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    modelsPath: "/models",
    chatPath: "/models/{model}:streamGenerateContent?alt=sse",
    aliases: ["google", "gemini", "google gemini"],
    keyHelpUrl: "https://aistudio.google.com/app/apikey",
  },
  {
    id: providerIdOf("openrouter"),
    label: "OpenRouter",
    protocol: "openai-chat",
    auth: "bearer",
    baseUrl: "https://openrouter.ai/api/v1",
    modelsPath: "/models",
    chatPath: "/chat/completions",
    aliases: ["openrouter", "open router"],
    keyHelpUrl: "https://openrouter.ai/keys",
  },
  {
    id: providerIdOf("claude"),
    label: "Claude",
    protocol: "anthropic-messages",
    auth: "x-api-key",
    baseUrl: "https://api.anthropic.com/v1",
    modelsPath: "/models?limit=100",
    chatPath: "/messages",
    aliases: ["claude", "anthropic"],
    keyHelpUrl: "https://console.anthropic.com/settings/keys",
  },
  {
    id: providerIdOf("openai"),
    label: "OpenAI",
    protocol: "openai-chat",
    auth: "bearer",
    baseUrl: "https://api.openai.com/v1",
    modelsPath: "/models",
    chatPath: "/chat/completions",
    aliases: ["openai", "open ai"],
    keyHelpUrl: "https://platform.openai.com/api-keys",
  },
  {
    id: providerIdOf("deepseek"),
    label: "DeepSeek",
    protocol: "openai-chat",
    auth: "bearer",
    baseUrl: "https://api.deepseek.com/v1",
    modelsPath: "/models",
    chatPath: "/chat/completions",
    aliases: ["deepseek", "deep seek"],
    keyHelpUrl: "https://platform.deepseek.com/api_keys",
  },
  {
    id: providerIdOf("mistral"),
    label: "Mistral",
    protocol: "openai-chat",
    auth: "bearer",
    baseUrl: "https://api.mistral.ai/v1",
    modelsPath: "/models",
    chatPath: "/chat/completions",
    aliases: ["mistral", "mistral ai"],
    keyHelpUrl: "https://console.mistral.ai/api-keys",
  },
  {
    id: providerIdOf("groq"),
    label: "Groq",
    protocol: "openai-chat",
    auth: "bearer",
    baseUrl: "https://api.groq.com/openai/v1",
    modelsPath: "/models",
    chatPath: "/chat/completions",
    aliases: ["groq"],
    keyHelpUrl: "https://console.groq.com/keys",
  },
  {
    id: providerIdOf("xai"),
    label: "xAI",
    protocol: "openai-chat",
    auth: "bearer",
    baseUrl: "https://api.x.ai/v1",
    modelsPath: "/models",
    chatPath: "/chat/completions",
    aliases: ["xai", "x ai", "grok"],
    keyHelpUrl: "https://console.x.ai/",
  },
  {
    id: providerIdOf("opencode"),
    label: "OpenCode",
    protocol: "opencode-hybrid",
    auth: "bearer",
    baseUrl: "https://opencode.ai/inference/openai/v1",
    modelsPath: "/models",
    chatPath: "/chat/completions",
    aliases: ["opencode", "open code"],
    keyHelpUrl: "https://opencode.ai/docs/console/models/",
    defaultSecret: "public",
    defaultModelPattern: /^(?:big-pickle|.*-free)$/,
  },
];

export type ProviderView = {
  readonly id: string;
  readonly label: string;
  readonly keyHelpUrl: string;
  readonly keyOptional: boolean;
};

export function providerViews(): readonly ProviderView[] {
  return DEFINITIONS.map((definition) => ({
    id: String(definition.id),
    label: definition.label,
    keyHelpUrl: definition.keyHelpUrl,
    keyOptional: definition.defaultSecret !== undefined,
  }));
}

export function definitions(
  baseUrls: Partial<Record<string, string>> = {},
): readonly ProviderDefinition[] {
  return DEFINITIONS.map((definition) => {
    const override = baseUrls[String(definition.id)];
    if (override === undefined) return definition;
    return {
      ...definition,
      baseUrl: override.replace(/\/$/, ""),
    };
  });
}

export function resolveProvider(
  raw: string,
  baseUrls: Partial<Record<string, string>> = {},
): ProviderDefinition {
  const normalized = raw
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, " ")
    .trim();
  const found = definitions(baseUrls).find(
    (definition) =>
      String(definition.id) === normalized ||
      definition.aliases.some((alias) => alias === normalized),
  );
  if (found === undefined) {
    throw new Error(
      `unknown provider "${raw}". Use one of: ${CONNECT_PROVIDER_IDS.join(", ")}`,
    );
  }
  return found;
}

export function definitionById(
  id: ProviderId,
  baseUrls: Partial<Record<string, string>> = {},
): ProviderDefinition {
  const provider = String(id);
  if (!isConnectProviderId(provider)) {
    throw new Error(`unknown provider "${provider}"`);
  }
  const found = definitions(baseUrls).find(
    (definition) => String(definition.id) === provider,
  );
  if (found === undefined) throw new Error(`unknown provider "${provider}"`);
  return found;
}

export function connectProviderIds(): readonly ConnectProviderId[] {
  return CONNECT_PROVIDER_IDS;
}
