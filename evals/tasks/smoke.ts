import type { EvalTask } from "../types.ts";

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
];
