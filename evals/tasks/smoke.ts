import type { EvalTask } from "../types.ts";

/** Workspace evidence the runner passes to a check after the run. */
type FileBytesContext = {
  readonly fileBytes: (relativePath: string) => Uint8Array | undefined;
};

const REPORT_TXT_BYTES: Uint8Array = new TextEncoder().encode(
  "eval-write-ok\n",
);

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((byte, index) => byte === b[index]);

export const smokeTasks: readonly EvalTask[] = [
  {
    id: "plain-answer",
    prompt: "answer briefly",
    script: [{ text: "ok" }],
    check: (result) => result.text === "ok" && result.stopReason === "end_turn",
  },
  {
    id: "read-evidence",
    prompt: "read eval.ts",
    script: [
      { calls: [{ id: "c1", name: "read", args: { path: "eval.ts" } }] },
      { text: "done" },
    ],
    acceptance: [
      { id: "read-eval", type: "file_read", subject: "eval.ts", tool: "read" },
    ],
    check: (result) => result.verification === "verified",
  },
  {
    id: "code-workspace-read",
    prompt: "read eval.ts under the code-workspace pack",
    script: [
      { calls: [{ id: "c3", name: "read", args: { path: "eval.ts" } }] },
      { text: "done" },
    ],
    acceptance: [
      {
        id: "read-pack",
        type: "file_read",
        subject: "eval.ts",
        tool: "read",
      },
    ],
    check: (result) => result.verification === "verified",
  },
  {
    id: "failed-read-is-refuted",
    prompt: "read missing.ts",
    script: [
      { calls: [{ id: "c2", name: "read", args: { path: "missing.ts" } }] },
      { text: "done" },
    ],
    acceptance: [
      {
        id: "read-missing",
        type: "file_read",
        subject: "missing.ts",
        tool: "read",
      },
    ],
    check: (result) => result.verification === "refuted",
  },
  {
    id: "write-and-verify",
    prompt:
      "create report.txt containing eval-write-ok, then read report.txt back",
    script: [
      {
        calls: [
          {
            id: "w1",
            name: "write",
            args: {
              files: [{ path: "report.txt", content: "eval-write-ok\n" }],
            },
          },
        ],
      },
      { calls: [{ id: "w2", name: "read", args: { path: "report.txt" } }] },
      { text: "done" },
    ],
    acceptance: [
      {
        id: "write-report",
        type: "file_write",
        subject: "report.txt",
        tool: "read",
      },
    ],
    check: (result, context?: FileBytesContext) => {
      const bytes = context?.fileBytes("report.txt");
      return (
        result.verification === "verified" &&
        result.verificationLedger?.mutations["report.txt"] !== undefined &&
        bytes !== undefined &&
        sameBytes(bytes, REPORT_TXT_BYTES)
      );
    },
  },
  {
    id: "shell-echo",
    prompt: "run echo eval-shell-ok",
    script: [
      {
        calls: [
          { id: "s1", name: "bash", args: { command: "echo eval-shell-ok" } },
        ],
      },
      { text: "eval-shell-ok" },
    ],
    acceptance: [
      {
        id: "shell-echo-run",
        type: "command",
        subject: "echo eval-shell-ok",
        tool: "bash",
      },
    ],
    check: (result) =>
      result.verification === "verified" && result.text === "eval-shell-ok",
  },
];
