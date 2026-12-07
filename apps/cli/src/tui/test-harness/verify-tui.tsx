import { PassThrough } from "node:stream";
import { render } from "ink";
import { resolveTheme } from "@morse/ui/theme";
import { GLYPH } from "@morse/ui/glyphs";
import type {
  Agent,
  AgentEvent,
  ApprovalRequest,
  RunOptions,
} from "@morse/core";
import type {
  AgentSelection,
  ConnectBridge,
  ConnectView,
} from "../../connect/bridge";
import { createScreen, type Screen } from "../terminal/screen";
import { MorseTui } from "../shell";
import type { TuiConfig } from "../state/state";
import type { SessionMeta } from "../types";

export type TuiDriver = {
  send: (keys: string) => Promise<void>;
  frame: () => string;
  frames: () => readonly string[];
  screen: () => string;
  screenModel: () => Screen;
  waitForFrame: (needles: string | readonly string[]) => Promise<void>;
  waitForOutput: (needle: string) => Promise<void>;
  waitForConnectCall: (needle: string) => Promise<void>;
  waitForSession: (matches: (session: SessionMeta) => boolean) => Promise<void>;
  output: () => string;
  rawOutput: () => string;
  runs: () => readonly string[];
  connectCalls: () => readonly string[];
  connectSelection: () => AgentSelection;
  session: () => SessionMeta;
  requestApproval: (request: ApprovalRequest) => Promise<boolean>;
  releaseRun: () => void;
  stop: () => Promise<void>;
};

const ANSI =
  /(\u001b\][^\u0007]*(?:\u0007|\u001b\\)|\u001b\[[0-9;?]*[A-Za-z]|\u001b[=>]|\r)/g;

function clean(chunk: string): string {
  return chunk.replace(ANSI, "");
}

export type TuiDriverOptions = Partial<TuiConfig> & {
  readonly connect?: ConnectBridge;
  readonly onConnectChange?: () => void | Promise<void>;
  readonly onSessionChange?: (session: SessionMeta) => void;
  readonly columns?: number;
  readonly rows?: number;
  readonly alternateScreen?: boolean;
};

export type TuiRunHooks = {
  onRun?: (prompt: string) => AgentEvent[] | Promise<AgentEvent[]>;
  /** Keep the run open until `releaseRun` is called. */
  gate?: boolean;
  fail?: Error;
};

export async function driveTui(
  options: TuiDriverOptions = {},
  hooks: TuiRunHooks = {},
): Promise<TuiDriver> {
  const {
    columns = 80,
    rows = 24,
    alternateScreen = true,
    ...tuiOptions
  } = options;
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const stdin = new PassThrough();
  Object.assign(stdout, { isTTY: true, columns, rows });
  Object.assign(stderr, { isTTY: true, columns, rows });
  Object.assign(stdin, {
    isTTY: true,
    setRawMode: () => stdin,
    ref: () => stdin,
    unref: () => stdin,
  });

  const written: string[] = [];
  const frames: string[] = [];
  const screen = createScreen(columns, rows);
  stdout.on("data", (chunk: Buffer | string) => {
    const value = chunk.toString();
    written.push(value);
    screen.write(value);
    const text = clean(value).trim();
    if (text.length > 0) frames.push(text);
  });
  const output = (): string => clean(written.join("\n"));

  const runCalls: string[] = [];
  const connectCalls: string[] = [];
  const approvalBridge: {
    request?: (request: ApprovalRequest) => Promise<boolean>;
  } = {};
  const emptyView: ConnectView = {
    backend: "codex",
    activeModelRef: null,
    activeModelLabel: null,
    activeKeyId: null,
    effort: null,
    keys: [],
    models: [],
  };
  let connectView = emptyView;
  const updateView = (next: ConnectView): ConnectView => {
    connectView = next;
    return next;
  };
  let sessionValue: SessionMeta = {
    cwd: tuiOptions.cwd ?? "C:/demo",
    model: tuiOptions.model ?? "luna",
    effort: tuiOptions.effort,
    watch: tuiOptions.watch ?? false,
    recordPath: tuiOptions.recordPath,
  };
  const connect: ConnectBridge = {
    view: async () => {
      connectCalls.push("view");
      return connectView;
    },
    providers: () => {
      connectCalls.push("providers");
      return [];
    },
    resolveProvider: (raw) => {
      connectCalls.push(`resolve:${raw}`);
      return undefined;
    },
    agentSelection: () => ({
      backend: connectView.backend,
      modelRef: connectView.activeModelRef,
      keyId: connectView.activeKeyId,
      effort: connectView.effort,
      updatedAt: 1,
    }),
    addKey: async () => {
      connectCalls.push("addKey");
      return updateView({ ...connectView, backend: "connect" });
    },
    loginChatGpt: async () => {
      connectCalls.push("loginChatGpt");
      return updateView({ ...connectView, backend: "connect" });
    },
    removeKey: async () => {
      connectCalls.push("removeKey");
      return updateView(connectView);
    },
    selectKey: async () => {
      connectCalls.push("selectKey");
      return updateView(connectView);
    },
    refresh: async () => {
      connectCalls.push("refresh");
      return updateView(connectView);
    },
    use: async (ref) => {
      connectCalls.push(`use:${ref}`);
      const models = tuiOptions.models ?? connectView.models;
      const model = models.find((item) => item.ref === ref);
      return updateView({
        ...connectView,
        backend: "connect",
        activeModelRef: ref,
        activeModelLabel: model?.displayName ?? ref,
        models: models.map((item) => ({ ...item, active: item.ref === ref })),
      });
    },
    useCodex: async () => {
      connectCalls.push("useCodex");
      return updateView(emptyView);
    },
    useCodexModel: async (ref) => {
      connectCalls.push(`useCodexModel:${ref}`);
      return updateView({
        ...connectView,
        backend: "codex",
        activeModelRef: ref,
      });
    },
    setEffort: async (effort) => {
      connectCalls.push(`effort:${effort ?? "default"}`);
      return updateView({ ...connectView, effort: effort ?? null });
    },
    remoteDeps: () => undefined,
    exportCredentialRef: async (id: string) => {
      void id;
      return {
        kind: "connect-key-ref",
        providerId: "openrouter",
        keyId: "key_openrouter",
        label: "fake key",
        fingerprint: "fake",
        createdAt: 1,
      };
    },
    importCredentialRef: async (ref) => {
      connectCalls.push("importCredentialRef");
      void ref;
      return updateView({
        ...connectView,
        backend: "connect",
        activeKeyId: "key_openrouter",
      });
    },
  };
  const activeConnect = tuiOptions.connect ?? connect;
  let release: (() => void) | null = null;
  const agent: Agent = {
    run: async (prompt: string, opts?: RunOptions) => {
      runCalls.push(prompt);
      const events: readonly AgentEvent[] = [
        { type: "user_message", text: prompt },
        ...((await hooks.onRun?.(prompt)) ?? []),
      ];
      for (const event of events) {
        opts?.onEvent?.(event);
      }
      if (hooks.gate === true) {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      if (hooks.fail !== undefined) throw hooks.fail;
      return { stopReason: "end_turn" } as never; // typed-ok: harness fake agent ends the turn for the driver
    },
    reset: () => undefined,
  } as never; // typed-ok: harness fake agent mirrors the shape the TUI consumes

  const instance = render(
    <MorseTui
      options={{
        model: "luna",
        cwd: "C:/demo",
        agent,
        approvalBridge,
        connect,
        ...tuiOptions,
        onSessionChange: (session) => {
          sessionValue = session;
          tuiOptions.onSessionChange?.(session);
        },
      }}
      theme={resolveTheme(tuiOptions.theme ?? "dark", {
        colorFgBg: process.env["COLORFGBG"],
      })}
    />,
    {
      stdin,
      stdout,
      stderr,
      interactive: true,
      exitOnCtrlC: false,
      alternateScreen,
      patchConsole: false,
      maxFps: 120,
    },
  );

  const flushFrame = async (): Promise<void> => {
    await new Promise<void>((resolve) => setTimeout(resolve, 30));
    await instance.waitUntilRenderFlush();
  };
  await flushFrame();

  const waitForFrame = async (
    needles: string | readonly string[],
  ): Promise<void> => {
    const expected = typeof needles === "string" ? [needles] : needles;
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
      const current = frames.at(-1) ?? "";
      if (expected.every((needle) => current.includes(needle))) return;
      await new Promise<void>((resolve) => setTimeout(resolve, 5));
    }
    throw new Error(
      `frame missing ${expected.map((needle) => JSON.stringify(needle)).join(", ")}\n${frames.at(-1) ?? ""}`,
    );
  };

  const waitFor = async (
    read: () => string,
    label: string,
    needle: string,
  ): Promise<void> => {
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
      if (read().includes(needle)) return;
      await new Promise<void>((resolve) => setTimeout(resolve, 5));
    }
    throw new Error(`${label} missing ${JSON.stringify(needle)}\n${read()}`);
  };

  return {
    send: async (keys: string) => {
      stdin.write(keys);
      await flushFrame();
    },
    frame: () => frames.at(-1) ?? "",
    screen: () => screen.text(),
    screenModel: () => screen,
    frames: () => frames,
    waitForFrame,
    waitForOutput: (needle) => waitFor(output, "output", needle),
    waitForConnectCall: (needle) =>
      waitFor(() => connectCalls.join("\n"), "connect call", needle),
    waitForSession: async (matches) => {
      const deadline = Date.now() + 2000;
      while (Date.now() < deadline) {
        if (matches(sessionValue)) return;
        await new Promise<void>((resolve) => setTimeout(resolve, 5));
      }
      throw new Error(
        `session did not reach the expected state\n${JSON.stringify(sessionValue)}`,
      );
    },
    output,
    rawOutput: () => written.join(""),
    runs: () => runCalls,
    connectCalls: () => connectCalls,
    connectSelection: () => activeConnect.agentSelection(),
    session: () => sessionValue,
    requestApproval: (request) =>
      approvalBridge.request?.(request) ?? Promise.resolve(false),
    releaseRun: () => {
      release?.();
      release = null;
    },
    stop: async () => {
      release?.();
      release = null;
      instance.unmount();
      await instance.waitUntilExit();
      stdout.end();
      stderr.end();
      stdin.end();
    },
  };
}

if (import.meta.main) {
  const composerLine = (driver: TuiDriver): string =>
    driver
      .frame()
      .split("\n")
      .find((value) => value.trimStart().startsWith(GLYPH.prompt))
      ?.trimStart() ?? driver.frame();

  const middle: readonly string[] = [
    "hello world",
    "\u0001",
    "\u001b[C",
    "\u001b[C",
    "\u001b[C",
    "\u001b[C",
    "\u001b[C",
  ];
  const probes: readonly {
    label: string;
    setup?: readonly string[];
    keys: string;
  }[] = [
    { label: "type", keys: "hello world" },
    { label: "home", setup: ["hello world", "\u001b[H"], keys: "!" },
    { label: "end", setup: ["hello world", "\u001b[H", "\u001b[F"], keys: "?" },
    { label: "ctrl+a", setup: ["hello world", "\u0001"], keys: "!" },
    {
      label: "ctrl+e",
      setup: ["hello world", "\u001b[H", "\u0005"],
      keys: "?",
    },
    { label: "ctrl+k", setup: middle, keys: "\u000b" },
    { label: "ctrl+u", setup: middle, keys: "\u0015" },
    { label: "alt+left", setup: ["fix bugs"], keys: "\u001bb!" },
    { label: "delete", setup: ["abc", "\u001b[H"], keys: "\u001b[3~" },
    { label: "paste", keys: "\u001b[200~one\r\ntwo\u001b[201~" },
  ];
  for (const probe of probes) {
    const driver = await driveTui();
    try {
      for (const keys of probe.setup ?? []) await driver.send(keys);
      await driver.send(probe.keys);
      console.log(`${probe.label}: ${JSON.stringify(composerLine(driver))}`);
    } finally {
      await driver.stop();
    }
  }

  const historyDriver = await driveTui();
  try {
    await historyDriver.send("first");
    await historyDriver.send("\r");
    await historyDriver.send("draft");
    await historyDriver.send("\u001b[A");
    console.log(`history: ${JSON.stringify(composerLine(historyDriver))}`);
  } finally {
    await historyDriver.stop();
  }

  const commandDriver = await driveTui();
  try {
    await commandDriver.send("/help");
    await commandDriver.send("\r");
    console.log(
      `help feedback: ${commandDriver.output().includes("clear the conversation")}`,
    );
    await commandDriver.send("/connect status");
    await commandDriver.send("\r");
    console.log(
      `connect calls: ${JSON.stringify(commandDriver.connectCalls())}`,
    );
  } finally {
    await commandDriver.stop();
  }
}
