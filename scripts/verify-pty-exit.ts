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

record(
  "real PTY raw mode, alternate screen, and Ctrl+C/Ctrl+D keypress restoration",
  "SKIP",
  "children here use pipes, not a PTY, so no terminal mode exists for this probe to restore or observe",
);

const failed = checks.filter((check) => check.status === "FAIL").length;
const skipped = checks.filter((check) => check.status === "SKIP").length;
const passed = checks.filter((check) => check.status === "PASS").length;
console.log(`\npty-exit: ${passed} PASS, ${failed} FAIL, ${skipped} SKIP`);
process.exit(failed === 0 ? 0 : 1);

export {};
