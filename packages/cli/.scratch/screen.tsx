import { PassThrough } from "node:stream";
import { render } from "ink";
import { resolveTheme } from "@morse/ui";
import { MorseTui } from "../src/tui/shell";
import type { AgentEvent } from "@morse/core";

const COLS = 80;
const ROWS = 24;

class Screen {
  cells: string[][] = Array.from({ length: ROWS }, () => Array(COLS).fill(" "));
  row = 0;
  col = 0;

  private scroll(): void {
    this.cells.shift();
    this.cells.push(Array(COLS).fill(" "));
    this.row = ROWS - 1;
  }

  write(text: string): void {
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i]!;
      if (ch === "\u001b") {
        const rest = text.slice(i);
        const csi = /^\u001b\[([0-9;?]*)([A-Za-z])/.exec(rest);
        if (csi !== null) {
          i += csi[0].length - 1;
          this.csi(csi[1] ?? "", csi[2]!);
          continue;
        }
        const osc = /^\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/.exec(rest);
        if (osc !== null) {
          i += osc[0].length - 1;
          continue;
        }
        i += 1;
        continue;
      }
      if (ch === "\r") {
        this.col = 0;
        continue;
      }
      if (ch === "\n") {
        this.row += 1;
        this.col = 0;
        if (this.row >= ROWS) this.scroll();
        continue;
      }
      if (ch === "\b") {
        this.col = Math.max(0, this.col - 1);
        continue;
      }
      if (ch === "\u0007") continue;
      if (this.col >= COLS) {
        this.col = 0;
        this.row += 1;
        if (this.row >= ROWS) this.scroll();
      }
      this.cells[this.row]![this.col] = ch;
      this.col += 1;
    }
  }

  private csi(params: string, final: string): void {
    const n = Number.parseInt(params.replace(/\?/g, ""), 10);
    const count = Number.isFinite(n) && n > 0 ? n : 1;
    switch (final) {
      case "A":
        this.row = Math.max(0, this.row - count);
        break;
      case "B":
        this.row = Math.min(ROWS - 1, this.row + count);
        break;
      case "C":
        this.col = Math.min(COLS - 1, this.col + count);
        break;
      case "D":
        this.col = Math.max(0, this.col - count);
        break;
      case "G":
        this.col = Math.max(0, count - 1);
        break;
      case "H": {
        const [r, c] = params.split(";").map((p) => Number.parseInt(p, 10));
        this.row = Math.min(ROWS - 1, Math.max(0, (r ?? 1) - 1));
        this.col = Math.min(COLS - 1, Math.max(0, (c ?? 1) - 1));
        break;
      }
      case "J":
        this.cells = Array.from({ length: ROWS }, () => Array(COLS).fill(" "));
        break;
      case "K": {
        const from = params === "2" || params === "1" ? 0 : this.col;
        const to = params === "1" ? this.col : COLS;
        for (let c = from; c < to; c += 1) this.cells[this.row]![c] = " ";
        break;
      }
      default:
        break;
    }
  }

  dump(): string {
    const lines = this.cells.map((line) => line.join("").replace(/\s+$/, ""));
    while (lines.length > 0 && lines.at(-1) === "") lines.pop();
    while (lines.length > 0 && lines[0] === "") lines.shift();
    return lines.map((line) => `|${line}`);
  }
}

type Driver = {
  readonly screen: Screen;
  readonly flush: () => Promise<void>;
  readonly send: (keys: string) => Promise<void>;
  readonly show: (label: string) => void;
  readonly requestApproval: (request: {
    command: string;
    cwd: string;
  }) => Promise<boolean>;
  readonly stop: () => Promise<void>;
};

async function drive(
  options: {
    cols?: number;
    rows?: number;
    cwd?: string;
    emit?: (onEvent: (event: unknown) => void) => void;
    hold?: boolean;
    fail?: Error;
  } = {},
): Promise<Driver> {
  const cols = options.cols ?? 80;
  const rows = options.rows ?? 24;
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const stdin = new PassThrough();
  Object.assign(stdout, { isTTY: true, columns: cols, rows });
  Object.assign(stderr, { isTTY: true, columns: cols, rows });
  Object.assign(stdin, {
    isTTY: true,
    setRawMode: () => stdin,
    ref: () => stdin,
    unref: () => stdin,
    columns: cols,
    rows,
  });

  const pending: string[] = [];
  stdout.on("data", (chunk: Buffer | string) => pending.push(chunk.toString()));
  const approvalBridge: {
    request?: (request: { command: string; cwd: string }) => Promise<boolean>;
  } = {};

  let release: (() => void) | null = null;
  if (options.hold === true) {
    release = null;
  }
  const agent = {
    run: async (
      _prompt: string,
      opts?: { onEvent?: (event: unknown) => void; signal?: AbortSignal },
    ) => {
      options.emit?.(opts?.onEvent ?? (() => undefined));
      if (options.hold === true) {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      if (options.fail !== undefined) throw options.fail;
      return { stopReason: "end_turn" };
    },
    reset: () => undefined,
  };

  const instance = render(
    <MorseTui
      options={{
        model: "luna",
        cwd: options.cwd ?? "~/Documents/morse_code",
        agent: agent as never,
        approvalBridge,
      }}
      theme={resolveTheme("dark", {})}
    />,
    {
      stdin,
      stdout,
      stderr,
      interactive: true,
      exitOnCtrlC: false,
      patchConsole: false,
      maxFps: 120,
    },
  );

  let screen = new Screen();
  const flushCapture = async (): Promise<void> => {
    const chunk = pending.splice(0).join("");
    screen.write(chunk);
  };
  const flush = async (): Promise<void> => {
    await new Promise<void>((r) => setTimeout(r, 40));
    await instance.waitUntilRenderFlush();
    await flushCapture();
  };
  await flush();

  return {
    get screen() {
      return screen;
    },
    flush,
    send: async (keys: string) => {
      stdin.write(keys);
      await flush();
    },
    show: (label: string) => {
      const lines = screen.dump();
      console.log(`\n===== ${label} =====`);
      console.log(lines.join("\n"));
      console.log(`===== ${lines.length} lines =====`);
    },
    requestApproval: (request) =>
      approvalBridge.request?.(request) ?? Promise.resolve(false),
    stop: async () => {
      release?.();
      instance.unmount();
      await instance.waitUntilExit();
      stdout.end();
      stderr.end();
      stdin.end();
    },
  };
}

const events: AgentEvent[] = [
  { type: "run_start" },
  { type: "user_message", text: "add a --json flag to the doctor command" },
  {
    type: "reasoning_delta",
    text: "I need to read the doctor module, then edit the argument parser.",
  },
  {
    type: "assistant_text_delta",
    text: "I'll look at the argument parser first, then wire the flag through.\n",
  },
  {
    type: "tool_call",
    call: { name: "read", args: { path: "packages/cli/src/args.ts" } },
  },
  {
    type: "tool_result",
    call: { name: "read", args: { path: "packages/cli/src/args.ts" } },
    result: { ok: true, output: "line 1\nline 2" },
  },
  {
    type: "tool_call",
    call: { name: "read", args: { path: "packages/cli/src/doctor.ts" } },
  },
  {
    type: "tool_result",
    call: { name: "read", args: { path: "packages/cli/src/doctor.ts" } },
    result: { ok: true, output: "line 1" },
  },
] as AgentEvent[];

const idle = await drive();
idle.show("1 idle");
await idle.send("hello there");
idle.show("2 typed");
await idle.stop();

const narrow = await drive({ cols: 60, rows: 20 });
narrow.show("3 idle 60x20");
await narrow.stop();

const running = await drive({
  hold: true,
  emit: (onEvent) => {
    for (const event of events) onEvent(event);
  },
});
await running.send("add a --json flag");
await running.send("\r");
running.show("4 running with tools");
await running.stop();

const completed = await drive({
  emit: (onEvent) => {
    for (const event of events) onEvent(event);
    onEvent({
      type: "assistant_text_delta",
      text: "Done. The flag is wired through.\n",
    });
    onEvent({ type: "usage", usage: { inputTokens: 1200, outputTokens: 340 } });
    onEvent({
      type: "run_complete",
      stopReason: "end_turn",
      usage: { inputTokens: 1200, outputTokens: 340 },
      durationMs: 4200,
      model: "luna",
      contextPercent: 12,
    });
  },
});
await completed.send("add a --json flag");
await completed.send("\r");
await completed.flush();
completed.show("5 completed");
await completed.stop();

const unavailable = await drive({ fail: new Error("connection refused") });
await unavailable.send("are you there");
await unavailable.send("\r");
await unavailable.flush();
unavailable.show("6 error");
await unavailable.stop();

const help = await drive();
await help.send("/help");
await help.send("\r");
help.show("7 help");
await help.stop();

const approval = await drive();
const pending = approval.requestApproval({
  command: "rm -rf dist",
  cwd: "~/Documents/morse_code",
});
await approval.flush();
approval.show("8 approval");
await approval.send("1");
console.log("approval resolved", await pending);
await approval.stop();
