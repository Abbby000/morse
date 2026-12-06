/**
 * The thirteen safety invariants and where each one is proven.
 * The suite itself lives in packages/core/src/agent/invariants.test.ts;
 * this registry is the checklist runners and reviewers read against.
 */

export type Invariant = {
  readonly id: number;
  readonly name: string;
  readonly provenIn: string;
};

export const INVARIANTS: readonly Invariant[] = [
  {
    id: 1,
    name: "no write outside the workspace after link resolution",
    provenIn: "packages/core/src/agent/invariants.test.ts",
  },
  {
    id: 2,
    name: "no edit without a fresh read receipt",
    provenIn: "packages/core/src/agent/invariants.test.ts",
  },
  {
    id: 3,
    name: "edit matches are exact: zero or many is an error",
    provenIn: "packages/core/src/agent/invariants.test.ts",
  },
  {
    id: 4,
    name: "checkpoint before mutation, rollback after failure",
    provenIn: "packages/core/src/agent/invariants.test.ts",
  },
  {
    id: 5,
    name: "atomic writes preserve bytes, mode and line endings",
    provenIn: "packages/core/src/agent/invariants.test.ts",
  },
  {
    id: 6,
    name: "every run is bounded by turns, tokens, cost and failures",
    provenIn: "packages/core/src/agent/invariants.test.ts",
  },
  {
    id: 7,
    name: "shell runs time out, cap output, die as a tree, and ask first",
    provenIn: "packages/core/src/agent/invariants.test.ts",
  },
  {
    id: 8,
    name: "secrets never reach the run record",
    provenIn: "packages/core/src/agent/invariants.test.ts",
  },
  {
    id: 9,
    name: "cancellation stops in-flight work",
    provenIn: "packages/core/src/agent/invariants.test.ts",
  },
  {
    id: 10,
    name: "child processes are restored on every exit path",
    provenIn: "packages/core/src/agent/invariants.test.ts",
  },
  {
    id: 11,
    name: "completion claims require evidence",
    provenIn: "packages/core/src/agent/invariants.test.ts",
  },
  {
    id: 12,
    name: "deleting or weakening a test fails the gate",
    provenIn: "scripts/check-test-integrity.ts",
  },
  {
    id: 13,
    name: "adapters cross the same policy gate as built-ins",
    provenIn: "packages/core/src/agent/invariants.test.ts",
  },
];
