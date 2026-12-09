import { expect, test } from "bun:test";
import type { ConnectBridge, ConnectView } from "../../connect/bridge";
import { driveTui } from "../test-harness/verify-tui";

const MODEL = {
  ref: "openrouter/gpt-test",
  providerId: "openrouter",
  displayName: "GPT Test",
  contextWindow: 8192,
  reasoningLevels: [],
  active: false,
};

function connectView(): ConnectView {
  return {
    backend: "connect",
    activeModelRef: null,
    activeModelLabel: null,
    activeKeyId: null,
    effort: null,
    keys: [],
    models: [MODEL],
  };
}

function makeBridge(overrides: Partial<ConnectBridge> = {}): ConnectBridge {
  let current = connectView();
  const update = (next: ConnectView): ConnectView => {
    current = next;
    return next;
  };
  return {
    view: async () => current,
    providers: () => [
      {
        id: "openrouter",
        label: "OpenRouter",
        keyHelpUrl: "https://openrouter.ai/keys",
        keyOptional: true,
      },
    ],
    resolveProvider: (raw) =>
      raw === "openrouter"
        ? {
            id: "openrouter",
            label: "OpenRouter",
            keyHelpUrl: "",
            keyOptional: true,
          }
        : undefined,
    agentSelection: () => ({
      backend: current.backend,
      modelRef: current.activeModelRef,
      keyId: current.activeKeyId,
      effort: current.effort,
      updatedAt: 1,
    }),
    addKey: async () => update({ ...current, backend: "connect" }),
    loginChatGpt: async () => update({ ...current, backend: "connect" }),
    removeKey: async () => current,
    selectKey: async () => current,
    refresh: async () => current,
    use: async (ref) =>
      update({
        ...current,
        backend: "connect",
        activeModelRef: ref,
        activeModelLabel: MODEL.displayName,
      }),
    useCodex: async () => update(connectView()),
    useCodexModel: async () => update(connectView()),
    setEffort: async () => current,
    remoteDeps: () => undefined,
    exportCredentialRef: async () => {
      throw new Error("unused");
    },
    importCredentialRef: async () => current,
    ...overrides,
  };
}

async function submit(
  driver: { send(keys: string): Promise<void> },
  text: string,
): Promise<void> {
  await driver.send(text);
  await driver.send("\r");
}

function failingReload(): () => never {
  return () => {
    throw new Error("reload failed");
  };
}

test("a connect mutation selects the model even when the agent reload fails", async () => {
  let reloads = 0;
  const driver = await driveTui({
    models: [MODEL],
    connect: makeBridge(),
    onConnectChange: () => {
      reloads += 1;
      throw new Error("reload failed");
    },
  });
  try {
    await submit(driver, "/connect use openrouter/gpt-test");
    await driver.waitForSession((session) => session.model === "GPT Test");
    expect(driver.output()).toContain("reload failed");
    expect(reloads).toBe(1);
  } finally {
    await driver.stop();
  }
});

test("the key wizard reaches model selection even when the agent reload fails", async () => {
  const driver = await driveTui({
    models: [MODEL],
    connect: makeBridge(),
    onConnectChange: failingReload(),
  });
  try {
    await submit(driver, "/connect add openrouter");
    await driver.waitForFrame("choose a model");
    expect(driver.frame()).toContain("GPT Test");
  } finally {
    await driver.stop();
  }
});

test("a model selection survives an agent reload failure", async () => {
  let reloads = 0;
  const driver = await driveTui({
    models: [MODEL],
    connect: makeBridge(),
    onConnectChange: () => {
      reloads += 1;
      throw new Error("reload failed");
    },
  });
  try {
    await submit(driver, "/models openrouter/gpt-test");
    await driver.waitForSession((session) => session.model === "GPT Test");
    expect(reloads).toBe(1);
  } finally {
    await driver.stop();
  }
});

test("ChatGPT login selects the account even when the agent reload fails", async () => {
  let reloads = 0;
  const driver = await driveTui({
    connect: makeBridge(),
    onConnectChange: () => {
      reloads += 1;
      throw new Error("reload failed");
    },
  });
  try {
    await submit(driver, "/connect login sk-test");
    await driver.waitForFrame("C:/demo │ connect");
    expect(reloads).toBe(1);
  } finally {
    await driver.stop();
  }
});

test("an imported credential is selected even when the agent reload fails", async () => {
  let reloads = 0;
  const driver = await driveTui({
    connect: makeBridge(),
    onConnectChange: () => {
      reloads += 1;
      throw new Error("reload failed");
    },
  });
  try {
    await submit(driver, '/connect import {"kind":"x"}');
    await driver.waitForFrame("C:/demo │ connect");
    expect(reloads).toBe(1);
  } finally {
    await driver.stop();
  }
});

test("a rejected model selection leaves the wizard open and usable", async () => {
  const driver = await driveTui({
    models: [MODEL],
    connect: makeBridge({
      use: async () => {
        throw new Error("use rejected");
      },
    }),
  });
  try {
    await submit(driver, "/connect");
    await driver.waitForFrame("choose a provider");
    await driver.send("\r");
    await driver.waitForFrame("choose a model");
    await driver.send("\r");
    expect(driver.frame()).toContain("use rejected");
    expect(driver.frame()).toContain("choose a model");
    await driver.send("\u001b");
    await driver.waitForFrame("enter:send");
    expect(driver.frame()).not.toContain("choose a model");
  } finally {
    await driver.stop();
  }
});

test("a theme selection does not reload the agent", async () => {
  let reloads = 0;
  const driver = await driveTui({
    onConnectChange: () => {
      reloads += 1;
    },
  });
  try {
    await submit(driver, "/theme light");
    expect(reloads).toBe(0);
    expect(driver.runs()).toEqual([]);
  } finally {
    await driver.stop();
  }
});

test("a submit while a run is active is ignored", async () => {
  const driver = await driveTui({}, { gate: true });
  try {
    await submit(driver, "first");
    await driver.waitForFrame("morsing");
    await submit(driver, "second");
    expect(driver.runs()).toEqual(["first"]);
    driver.releaseRun();
  } finally {
    await driver.stop();
  }
});

test("a queued type-ahead prompt starts the next run after the first finishes", async () => {
  const driver = await driveTui({}, { gate: true });
  try {
    await submit(driver, "first prompt");
    await driver.waitForFrame("morsing");
    await submit(driver, "second prompt");
    expect(driver.runs()).toEqual(["first prompt"]);
    driver.releaseRun();
    const deadline = Date.now() + 2000;
    while (driver.runs().length < 2 && Date.now() < deadline) {
      await new Promise<void>((resolve) => setTimeout(resolve, 5));
    }
    expect(driver.runs()).toEqual(["first prompt", "second prompt"]);
    await driver.waitForFrame("morsing");
    expect(driver.runs()).toEqual(["first prompt", "second prompt"]);
    driver.releaseRun();
  } finally {
    await driver.stop();
  }
});

test("an aborted run settles as cancelled once when the agent ignores the signal", async () => {
  const driver = await driveTui({}, { gate: true });
  try {
    await submit(driver, "first");
    await driver.waitForFrame("morsing");
    await driver.send("\u0003");
    driver.releaseRun();
    await driver.waitForFrame("cancelled");
    expect(driver.output().match(/Interrupted/g) ?? []).toHaveLength(1);
  } finally {
    await driver.stop();
  }
});

test("an approval choice drains its effect and resumes the run", async () => {
  const driver = await driveTui({}, { gate: true });
  try {
    await submit(driver, "first");
    await driver.waitForFrame("morsing");
    const pending = driver.requestApproval({
      command: "run risky",
      cwd: "/demo",
    });
    await driver.waitForFrame("waiting for you");
    await driver.send("1");
    await driver.send("\r");
    await pending;
    expect(driver.frame()).not.toContain("waiting for you");
  } finally {
    await driver.stop();
  }
});
