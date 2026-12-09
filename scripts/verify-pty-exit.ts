import { fileURLToPath } from "node:url";

type CheckStatus = "PASS" | "FAIL" | "SKIP";

type Check = {
  readonly name: string;
  readonly status: CheckStatus;
  readonly detail: string;
};

const checks: Check[] = [];

function record(name: string, status: CheckStatus, detail: string): void {
  checks.push({ name, status, detail });
  console.log(`${status}  ${name}  (${detail})`);
}

const LOOP = 'console.log("ready"); setInterval(() => {}, 1000);';
const EOF_CHILD =
  'console.log("ready"); process.stdin.on("data", () => {}); process.stdin.on("end", () => { console.log("got-eof"); process.exit(0); }); setInterval(() => {}, 1000);';

function stdioFlags(): {
  stdinTTY: boolean;
  stdinRaw: boolean;
  stdoutTTY: boolean;
} {
  const stdin = process.stdin as {
    readonly isTTY?: boolean;
    readonly isRaw?: boolean;
  };
  return {
    stdinTTY: stdin.isTTY ?? false,
    stdinRaw: stdin.isRaw ?? false,
    stdoutTTY: process.stdout.isTTY ?? false,
  };
}

type LoopChild = {
  readonly proc: ReturnType<typeof Bun.spawn>;
  readonly pump: Promise<void>;
  readonly waitFor: (text: string, ms: number) => Promise<boolean>;
  readonly output: () => string;
};

function spawnLoop(script: string): LoopChild {
  const proc = Bun.spawn([process.execPath, "-e", script], {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  let buffer = "";
  const decoder = new TextDecoder();
  const pump = (async () => {
    const reader = proc.stdout.getReader();
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      buffer += decoder.decode(part.value, { stream: true });
    }
  })().catch(() => {});
  void new Response(proc.stderr).text().catch(() => "");
  return {
    proc,
    pump,
    waitFor: async (text, ms) => {
      const deadline = Date.now() + ms;
      while (Date.now() < deadline) {
        if (buffer.includes(text)) return true;
        await Bun.sleep(25);
      }
      return buffer.includes(text);
    },
    output: () => buffer,
  };
}

async function exitedWithin(
  proc: LoopChild["proc"],
  ms: number,
): Promise<{ exited: boolean; code: number | null }> {
  const result = await Promise.race([
    proc.exited.then((code) => ({ exited: true, code })),
    Bun.sleep(ms).then(() => ({ exited: false, code: null })),
  ]);
  return result;
}

async function stopChild(child: LoopChild): Promise<void> {
  try {
    child.proc.kill();
  } catch {
    return;
  }
  await Promise.race([child.proc.exited, Bun.sleep(2000)]);
  await Promise.race([child.pump, Bun.sleep(1000)]);
}

function exitDetail(proc: LoopChild["proc"]): string {
  return `code=${proc.exitCode ?? "null"} signal=${proc.signalCode ?? "none"}`;
}

async function killTrial(
  name: string,
  signal?: "SIGTERM" | "SIGINT",
): Promise<void> {
  const child = spawnLoop(LOOP);
  try {
    if (!(await child.waitFor("ready", 5000))) {
      record(name, "FAIL", "child never announced ready");
      return;
    }
    if (signal === undefined) child.proc.kill();
    else child.proc.kill(signal);
    const result = await exitedWithin(child.proc, 5000);
    if (result.exited) {
      record(
        name,
        "PASS",
        `child exited within 5000ms, ${exitDetail(child.proc)}`,
      );
    } else {
      record(name, "FAIL", "child still running 5000ms after kill");
    }
  } catch (error) {
    record(name, "FAIL", String(error).split("\n")[0] ?? "");
  } finally {
    await stopChild(child);
  }
}

async function sighupTrial(): Promise<void> {
  const name = "SIGHUP terminates loop child";
  const child = spawnLoop(LOOP);
  try {
    if (!(await child.waitFor("ready", 5000))) {
      record(name, "FAIL", "child never announced ready");
      return;
    }
    let thrown = "";
    try {
      child.proc.kill("SIGHUP");
    } catch (error) {
      thrown = String(error).split("\n")[0] ?? "";
    }
    const result = await exitedWithin(child.proc, 800);
    if (result.exited) {
      record(
        name,
        "PASS",
        `child exited after kill(SIGHUP), ${exitDetail(child.proc)}`,
      );
    } else if (process.platform === "win32") {
      record(
        name,
        "SKIP",
        thrown === ""
          ? "kill(SIGHUP) left the child running and Windows has no SIGHUP delivery to this child"
          : `kill(SIGHUP) failed: ${thrown}; Windows has no SIGHUP delivery to this child`,
      );
    } else {
      record(name, "FAIL", "child still running 800ms after kill(SIGHUP)");
    }
  } finally {
    await stopChild(child);
  }
}

type PipeStdin = { end: () => void };

function hasEnd(value: unknown): value is PipeStdin {
  return (
    typeof value === "object" &&
    value !== null &&
    "end" in value &&
    typeof value["end"] === "function"
  );
}

async function eofTrial(): Promise<void> {
  const name =
    "stdin EOF runs child cleanup and exits 0 (Ctrl+D analogue over a pipe, not a PTY keypress)";
  const child = spawnLoop(EOF_CHILD);
  try {
    if (!(await child.waitFor("ready", 5000))) {
      record(name, "FAIL", "child never announced ready");
      return;
    }
    const stdin = child.proc.stdin;
    if (hasEnd(stdin)) stdin.end();
    const result = await exitedWithin(child.proc, 5000);
    await Promise.race([child.pump, Bun.sleep(1000)]);
    const sawCleanup = child.output().includes("got-eof");
    if (result.exited && result.code === 0 && sawCleanup) {
      record(name, "PASS", "child printed got-eof and exited code=0");
    } else {
      record(
        name,
        "FAIL",
        `exited=${result.exited} code=${result.code} cleanupMarker=${sawCleanup}`,
      );
    }
  } catch (error) {
    record(name, "FAIL", String(error).split("\n")[0] ?? "");
  } finally {
    await stopChild(child);
  }
}

function ptyTuiChildScript(shellEntry: string): string {
  return `
(async () => {
  const view = { backend: "codex", activeModelRef: null, activeModelLabel: null, activeKeyId: null, effort: null, keys: [], models: [] };
  const connect = {
    view: async () => view, providers: () => [], resolveProvider: () => undefined,
    agentSelection: () => ({ backend: "codex", modelRef: null, keyId: null, effort: null, updatedAt: 1 }),
    addKey: async () => view, loginChatGpt: async () => view, removeKey: async () => view,
    selectKey: async () => view, refresh: async () => view, use: async () => view,
    useCodex: async () => view, useCodexModel: async () => view, setEffort: async () => view,
    remoteDeps: () => undefined,
    exportCredentialRef: async () => ({ kind: "connect-key-ref", providerId: "x", keyId: "k", label: "l", fingerprint: "f", createdAt: 1 }),
    importCredentialRef: async () => view,
  };
  const session = { run: async () => undefined, reset: () => undefined, resume: () => undefined, respondApproval: () => undefined, onApprovalRequest: () => () => undefined, close: () => undefined };
  const shell = await import(${JSON.stringify(shellEntry)});
  process.stdout.write("PTYMAIN\\n");
  const done = shell.startInkTui({ model: "luna", cwd: process.cwd(), session, connect });
  const iv = setInterval(() => { process.stdout.write("DURINGPTY raw=" + String(process.stdin.isRaw) + "\\n"); }, 250);
  await done;
  clearInterval(iv);
  await new Promise((resolve) => process.stdout.write("AFTEREXIT raw=" + String(process.stdin.isRaw) + "\\n", resolve));
  await new Promise((resolve) => setTimeout(resolve, 800));
})().catch((e) => { process.stdout.write("CHILDERR " + String((e && e.stack) || e).slice(0, 400) + "\\n"); process.exit(3); });
`;
}

type PtyAssessment = {
  readonly duringRaw: boolean;
  readonly afterRaw: boolean;
  readonly altRestored: boolean;
  readonly mainRepainted: boolean;
  readonly altSequences: boolean;
  readonly cursorLast: string;
  readonly cursorShown: boolean;
  readonly passed: boolean;
};

function lastCursorShow(stream: string): { last: string; lastShowAt: number } {
  let last = "";
  let lastShowAt = -1;
  for (const match of stream.matchAll(/\u001b\[\?25([hl])/g)) {
    last = match[1] ?? "";
    if (last === "h") lastShowAt = match.index;
  }
  return { last, lastShowAt };
}

function assessPtyStream(
  stream: string,
  exited: boolean,
  code: number | null,
): PtyAssessment {
  const duringRaw = stream.includes("DURINGPTY raw=true");
  const afterRaw =
    stream.includes("AFTEREXIT raw=false") &&
    stream.indexOf("AFTEREXIT") > stream.indexOf("DURINGPTY");
  const firstMain = stream.indexOf("PTYMAIN");
  const lastMain = stream.lastIndexOf("PTYMAIN");
  const firstAlt = stream.indexOf("luna");
  const lastAlt = stream.lastIndexOf("luna");
  const mainRepainted =
    firstMain !== -1 &&
    lastAlt !== -1 &&
    lastMain > lastAlt &&
    firstMain < firstAlt;
  const enterAlt = stream.indexOf("\u001b[?1049h");
  const leaveAlt = stream.indexOf("\u001b[?1049l");
  const altSequences = enterAlt !== -1 && leaveAlt > enterAlt;
  const altRestored =
    process.platform === "win32" ? mainRepainted : altSequences;
  const cursor = lastCursorShow(stream);
  const cursorShown =
    cursor.last === "h" &&
    (process.platform === "win32" ? cursor.lastShowAt > lastAlt : true);
  const passed =
    duringRaw && afterRaw && exited && code === 0 && altRestored && cursorShown;
  return {
    duringRaw,
    afterRaw,
    altRestored,
    mainRepainted,
    altSequences,
    cursorLast: cursor.last,
    cursorShown,
    passed,
  };
}

function waitForStreamText(
  read: () => string,
  needle: string,
  ms: number,
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const deadline = Date.now() + ms;
    const poll = (): void => {
      if (read().includes(needle)) {
        resolve(true);
        return;
      }
      if (Date.now() >= deadline) {
        resolve(false);
        return;
      }
      setTimeout(poll, 25);
    };
    poll();
  });
}

async function ptyRestorationTrial(): Promise<void> {
  const name = "real PTY TUI restoration on double Ctrl+C (Bun.spawn terminal)";
  const cliDir = fileURLToPath(new URL("../apps/cli/", import.meta.url));
  const shellEntry = new URL(
    "../apps/cli/src/tui/shell/index.ts",
    import.meta.url,
  ).href;
  let stream = "";
  const decoder = new TextDecoder();
  let proc: ReturnType<typeof Bun.spawn>;
  try {
    proc = Bun.spawn([process.execPath, "-e", ptyTuiChildScript(shellEntry)], {
      cwd: cliDir,
      terminal: {
        cols: 80,
        rows: 24,
        data: (_terminal, data) => {
          stream += decoder.decode(data, { stream: true });
        },
      },
    });
  } catch (error) {
    record(
      name,
      "FAIL",
      `Bun.spawn terminal failed: ${String(error).split("\n")[0] ?? ""}`,
    );
    return;
  }
  const terminal = proc.terminal;
  if (terminal === undefined) {
    record(
      name,
      "FAIL",
      "Bun.spawn returned no terminal for the terminal option",
    );
    try {
      proc.kill();
    } catch {
      return;
    }
    await Promise.race([proc.exited, Bun.sleep(2000)]);
    return;
  }
  const waitForStream = (needle: string, ms: number): Promise<boolean> =>
    waitForStreamText(() => stream, needle, ms);
  try {
    if (!(await waitForStream("DURINGPTY", 15000))) {
      const tail = stream.replace(/\s+/g, " ").slice(-200);
      record(name, "FAIL", `TUI never painted on the PTY; tail=${tail}`);
      return;
    }
    terminal.write("\u0003");
    await Bun.sleep(250);
    terminal.write("\u0003");
    await waitForStream("AFTEREXIT", 5000);
    const result = await exitedWithin(proc, 10000);
    await Bun.sleep(300);
    const a = assessPtyStream(stream, result.exited, result.code);
    record(
      name,
      a.passed ? "PASS" : "FAIL",
      `Bun PTY 80x24 real TUI: duringRaw=${a.duringRaw} exited=${result.exited} code=${result.code} afterRawOff=${a.afterRaw} altRestored=${a.altRestored} mainRepaint=${a.mainRepainted} altSeq=${a.altSequences} cursorLast=${a.cursorLast === "" ? "none" : a.cursorLast} cursorShown=${a.cursorShown}`,
    );
  } catch (error) {
    record(name, "FAIL", String(error).split("\n")[0] ?? "");
  } finally {
    if (proc.exitCode === null && proc.signalCode === null) {
      try {
        proc.kill();
      } catch {
        terminal.close();
        return;
      }
      await Promise.race([proc.exited, Bun.sleep(2000)]);
    }
    try {
      terminal.close();
    } catch {
      return;
    }
  }
}

const before = stdioFlags();

await killTrial("default kill() terminates loop child");
await killTrial("kill(SIGTERM) terminates loop child", "SIGTERM");
await killTrial("kill(SIGINT) terminates loop child", "SIGINT");
await sighupTrial();
await eofTrial();

const after = stdioFlags();
const flagsUnchanged = JSON.stringify(before) === JSON.stringify(after);
record(
  "parent stdio flags unchanged by the probe",
  flagsUnchanged ? "PASS" : "FAIL",
  `before=${JSON.stringify(before)} after=${JSON.stringify(after)}`,
);

await ptyRestorationTrial();

const failed = checks.filter((check) => check.status === "FAIL").length;
const skipped = checks.filter((check) => check.status === "SKIP").length;
const passed = checks.filter((check) => check.status === "PASS").length;
console.log(`\npty-exit: ${passed} PASS, ${failed} FAIL, ${skipped} SKIP`);
process.exit(failed === 0 ? 0 : 1);

export {};
