import { describe, expect, test } from "bun:test";
import type {
  ConnectBridge,
  ConnectProviderView,
  ConnectView,
} from "../connect/bridge";
import { driveTui } from "./test-harness/verify-tui";

const PROVIDERS: readonly ConnectProviderView[] = [
  {
    id: "google",
    label: "Google Gemini",
    keyHelpUrl: "https://aistudio.google.com/apikey",
    keyOptional: false,
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    keyHelpUrl: "https://openrouter.ai/keys",
    keyOptional: false,
  },
  {
    id: "claude",
    label: "Claude",
    keyHelpUrl: "https://console.anthropic.com/settings/keys",
    keyOptional: false,
  },
  {
    id: "openai",
    label: "OpenAI",
    keyHelpUrl: "https://platform.openai.com/api-keys",
    keyOptional: false,
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    keyHelpUrl: "https://platform.deepseek.com/api_keys",
    keyOptional: false,
  },
  {
    id: "mistral",
    label: "Mistral",
    keyHelpUrl: "https://console.mistral.ai/api-keys",
    keyOptional: false,
  },
  {
    id: "groq",
    label: "Groq",
    keyHelpUrl: "https://console.groq.com/keys",
    keyOptional: false,
  },
  {
    id: "xai",
    label: "xAI",
    keyHelpUrl: "https://console.x.ai",
    keyOptional: false,
  },
  {
    id: "opencode",
    label: "OpenCode",
    keyHelpUrl: "https://opencode.ai/docs/console/models/",
    keyOptional: true,
  },
];

function emptyView(): ConnectView {
  return {
    backend: "codex",
    activeModelRef: null,
    activeModelLabel: null,
    activeKeyId: null,
    effort: null,
    keys: [],
    models: [],
  };
}

function modelView(): ConnectView {
  return {
    backend: "connect",
    activeModelRef: null,
    activeModelLabel: null,
    activeKeyId: "key_openrouter",
    effort: null,
    keys: [
      {
        id: "key_openrouter",
        providerId: "openrouter",
        label: "OpenRouter key",
        masked: "••••5678",
        lastUsedAt: 1,
        lastAuthErrorAt: null,
        disabled: false,
      },
    ],
    models: [
      {
        ref: "openrouter/gpt-test",
        providerId: "openrouter",
        displayName: "GPT Test",
        contextWindow: 8192,
        reasoningLevels: ["low", "medium", "high"],
        active: false,
      },
    ],
  };
}

function openCodeView(): ConnectView {
  return {
    backend: "connect",
    activeModelRef: null,
    activeModelLabel: null,
    activeKeyId: "key_opencode",
    effort: null,
    keys: [
      {
        id: "key_opencode",
        providerId: "opencode",
        label: "OpenCode key",
        masked: "••••blic",
        lastUsedAt: 1,
        lastAuthErrorAt: null,
        disabled: false,
      },
    ],
    models: [
      {
        ref: "opencode/deepseek-v4.1-flash-free",
        providerId: "opencode",
        displayName: "DeepSeek V4.1 Flash Free",
        contextWindow: 200_000,
        reasoningLevels: ["low", "high", "max"],
        active: false,
      },
    ],
  };
}

function fakeConnect(
  initial: ConnectView = emptyView(),
  addKeyError?: string,
): { bridge: ConnectBridge; calls: string[]; view(): ConnectView } {
  let current = initial;
  const calls: string[] = [];
  const record = (call: string, view: ConnectView = current): ConnectView => {
    calls.push(call);
    current = view;
    return view;
  };
  const bridge: ConnectBridge = {
    view: async () => record("view"),
    providers: () => {
      calls.push("providers");
      return PROVIDERS;
    },
    resolveProvider: (raw) => {
      calls.push(`resolve:${raw}`);
      const needle = raw.trim().toLowerCase();
      return PROVIDERS.find(
        (provider) =>
          provider.id === needle || provider.label.toLowerCase() === needle,
      );
    },
    agentSelection: () => ({
      backend: current.backend,
      modelRef: current.activeModelRef,
      keyId: current.activeKeyId,
      effort: current.effort,
      updatedAt: 1,
    }),
    addKey: async ({ provider, secret }) => {
      calls.push(`addKey:${provider}:${secret}`);
      if (addKeyError !== undefined) throw new Error(addKeyError);
      if (provider === "openrouter") return record("added", modelView());
      if (provider === "opencode") return record("added", openCodeView());
      return record("added", current);
    },
    loginChatGpt: async (secret: string, label?: string) => {
      calls.push(`loginChatGpt:${secret}:${label ?? ""}`);
      return record("loggedInChatGpt", {
        ...current,
        backend: "connect",
        keys: [
          ...current.keys,
          {
            id: `key_chatgpt_${calls.length}`,
            providerId: "chatgpt",
            label: label ?? "ChatGPT login",
            masked: "••••",
            lastUsedAt: null,
            lastAuthErrorAt: null,
            disabled: false,
          },
        ],
      });
    },
    removeKey: async (id) => record(`remove:${id}`),
    selectKey: async (id) => record(`key:${id}`),
    refresh: async (provider) => record(`refresh:${provider ?? "all"}`),
    use: async (ref) =>
      record(`use:${ref}`, {
        ...current,
        activeModelRef: ref,
        activeModelLabel:
          current.models.find((model) => model.ref === ref)?.displayName ?? ref,
        models: current.models.map((model) => ({
          ...model,
          active: model.ref === ref,
        })),
      }),
    useCodex: async () => record("use:codex", emptyView()),
    useCodexModel: async (ref) => record(`useCodexModel:${ref}`, current),
    setEffort: async (effort) =>
      record(`effort:${effort ?? "none"}`, {
        ...current,
        effort: effort ?? null,
      }),
    remoteDeps: () => undefined,
    exportCredentialRef: async (id: string) => {
      throw new Error(`unexpected export of ${id}`);
    },
    importCredentialRef: async (ref) => {
      void ref;
      return current;
    },
  };
  return { bridge, calls, view: () => current };
}

async function submit(
  driver: { send(keys: string): Promise<void> },
  text: string,
) {
  await driver.send(text);
  await driver.send("\r");
}

async function waitFor(check: () => boolean): Promise<void> {
  const deadline = Date.now() + 2000;
  while (!check() && Date.now() < deadline) {
    await Bun.sleep(10);
  }
}

describe("connect TUI", () => {
  test("key help becomes an OSC 8 link when hyperlinks are enabled", async () => {
    const previous = process.env["MORSE_HYPERLINKS"];
    process.env["MORSE_HYPERLINKS"] = "1";
    const fake = fakeConnect();
    const driver = await driveTui({ connect: fake.bridge });
    try {
      await submit(driver, "/connect add openrouter");
      expect(driver.frame()).toContain("OpenRouter API key");
      expect(driver.rawOutput()).toContain(
        "\u001b]8;;https://openrouter.ai/keys\u0007https://openrouter.ai/keys\u001b]8;;\u0007",
      );
    } finally {
      await driver.stop();
      if (previous === undefined) delete process.env["MORSE_HYPERLINKS"];
      else process.env["MORSE_HYPERLINKS"] = previous;
    }
  });

  test("key help stays plain text when hyperlinks are disabled", async () => {
    const previous = process.env["MORSE_HYPERLINKS"];
    process.env["MORSE_HYPERLINKS"] = "0";
    const fake = fakeConnect();
    const driver = await driveTui({ connect: fake.bridge });
    try {
      await submit(driver, "/connect add openrouter");
      expect(driver.frame()).toContain("https://openrouter.ai/keys");
      expect(driver.rawOutput()).not.toContain("\u001b]8;;");
    } finally {
      await driver.stop();
      if (previous === undefined) delete process.env["MORSE_HYPERLINKS"];
      else process.env["MORSE_HYPERLINKS"] = previous;
    }
  });

  test("the wizard adds a key and selects a fetched model", async () => {
    const fake = fakeConnect();
    let reloads = 0;
    const driver = await driveTui({
      connect: fake.bridge,
      onConnectChange: () => {
        reloads += 1;
      },
    });
    try {
      await submit(driver, "/connect");
      expect(driver.frame()).toContain(
        "enter select · number jumps · esc cancel",
      );
      expect(driver.frame()).toContain("Google Gemini");
      expect(driver.frame()).toContain("xAI");

      await driver.send("\u001b[B");
      await driver.send("\r");
      expect(driver.frame()).toContain("OpenRouter API key");
      expect(driver.frame()).toContain("openrouter.ai/keys");

      await driver.send("sk-super-secret-1234");
      expect(driver.frame()).not.toContain("sk-super-secret-1234");
      await driver.send("\r");

      await waitFor(() =>
        fake.calls.includes("addKey:openrouter:sk-super-secret-1234"),
      );
      expect(fake.calls).toContain("addKey:openrouter:sk-super-secret-1234");
      await driver.waitForFrame("choose a model");
      expect(driver.frame()).toContain("openrouter/gpt-test");

      await driver.send("\r");
      await waitFor(
        () => fake.calls.includes("use:openrouter/gpt-test") && reloads >= 2,
      );
      expect(fake.calls).toContain("use:openrouter/gpt-test");
      expect(driver.frame()).toContain("C:/demo │ openrouter/gpt-test");
      expect(reloads).toBeGreaterThanOrEqual(2);
      expect(driver.runs()).toEqual([]);
    } finally {
      await driver.stop();
    }
  });

  test("slash commands refresh models and select a model", async () => {
    const fake = fakeConnect(modelView());
    let reloads = 0;
    const driver = await driveTui({
      connect: fake.bridge,
      onConnectChange: () => {
        reloads += 1;
      },
    });
    try {
      await submit(driver, "/connect providers");
      await driver.waitForFrame("openrouter OpenRouter");
      expect(driver.output()).toContain("openrouter OpenRouter");

      await submit(driver, "/connect models openrouter");
      await driver.waitForFrame("openrouter/gpt-test GPT Test");
      expect(driver.output()).toContain("openrouter/gpt-test GPT Test");

      await submit(driver, "/connect refresh openrouter");
      await waitFor(
        () =>
          fake.calls.includes("resolve:openrouter") &&
          fake.calls.includes("refresh:openrouter"),
      );
      expect(fake.calls).toContain("resolve:openrouter");
      expect(fake.calls).toContain("refresh:openrouter");

      await submit(driver, "/connect use openrouter/gpt-test");
      await waitFor(
        () => fake.calls.includes("use:openrouter/gpt-test") && reloads >= 2,
      );
      expect(fake.calls).toContain("use:openrouter/gpt-test");
      expect(driver.frame()).toContain("C:/demo │ openrouter/gpt-test");
      expect(reloads).toBeGreaterThanOrEqual(2);
    } finally {
      await driver.stop();
    }
  });

  test("a keyless provider adds without asking for a key", async () => {
    const fake = fakeConnect();
    const driver = await driveTui({ connect: fake.bridge });
    try {
      await submit(driver, "/connect add opencode");
      await driver.waitForFrame("choose a model");
      expect(driver.frame()).not.toContain("OpenCode API key");
      expect(fake.calls).toContain("addKey:opencode:");
      expect(driver.frame()).toContain("opencode/deepseek-v4.1-flash-free");

      await driver.send("\r");
      expect(fake.calls).toContain("use:opencode/deepseek-v4.1-flash-free");
    } finally {
      await driver.stop();
    }
  });

  test("the wizard skips the secret step for a keyless provider", async () => {
    const fake = fakeConnect();
    const driver = await driveTui({ connect: fake.bridge });
    try {
      await submit(driver, "/connect");
      await driver.waitForFrame("choose a provider");
      await driver.send("9");
      await driver.send("\r");
      await driver.waitForFrame("choose a model");

      expect(driver.frame()).not.toContain("OpenCode API key");
      expect(fake.calls).toContain("addKey:opencode:");
    } finally {
      await driver.stop();
    }
  });

  test("a rejected key stays in the wizard and never renders the secret", async () => {
    const fake = fakeConnect(emptyView(), "openrouter rejected the key");
    let reloads = 0;
    const driver = await driveTui({
      connect: fake.bridge,
      onConnectChange: () => {
        reloads += 1;
      },
    });
    try {
      await submit(driver, "/connect add openrouter");
      expect(driver.frame()).toContain("OpenRouter API key");

      await driver.send("wrong-key-9999");
      await driver.send("\r");
      expect(fake.calls).toContain("addKey:openrouter:wrong-key-9999");
      expect(driver.frame()).toContain("openrouter rejected the key");
      expect(driver.frame()).toContain("OpenRouter API key");
      expect(driver.frame()).not.toContain("wrong-key-9999");
      expect(driver.output()).not.toContain("wrong-key-9999");
      expect(reloads).toBe(0);
    } finally {
      await driver.stop();
    }
  });
});
