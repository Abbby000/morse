import { CORE_PACK, type ConstraintPack } from "./core";

// Capabilities name real tool ids. Dispatch uses the tool name as the
// action capability, so prose capability strings would never match.
// Prose preconditions below stay as documentation. Typed constraints
// at pack level are the mechanically evaluated rules.
export const CODE_WORKSPACE_PACK: ConstraintPack = {
  name: "code-workspace",
  extends: CORE_PACK.name,
  // Typed constraints are mechanically evaluated. `write` only requires a
  // fresh receipt when the target already has a File entity in memory, so
  // creating a new file is never blocked by a missing receipt.
  constraints: [
    {
      name: "edit-needs-fresh-receipt",
      kind: "requires",
      policy: "deny",
      capability: "edit",
      requires: "fresh-read-receipt:{path}",
    },
    {
      name: "write-needs-fresh-receipt",
      kind: "requires",
      policy: "deny",
      capability: "write",
      when: "file:{path}",
      requires: "fresh-read-receipt:{path}",
    },
  ],
  entityTypes: [
    {
      name: "File",
      description:
        "A workspace file identified by its canonical path and current hash.",
      capabilities: ["read", "edit", "write", "search", "list"],
      constraints: ["a path resolves to one canonical File entity"],
      preconditions: [
        "edit is preceded by a fresh ReadReceipt for this file",
        "a checkpoint snapshot exists before this file is mutated",
      ],
    },
    {
      name: "ReadReceipt",
      description:
        "Proof that a file was read at a specific hash in this session.",
      capabilities: ["read", "edit"],
      constraints: [
        "a receipt is stale when the file hash differs from the receipt hash",
      ],
      preconditions: [
        "the file was read in this session",
        "the receipt hash matches the current file hash",
      ],
    },
    {
      name: "Checkpoint",
      description:
        "A snapshot of file bytes taken before mutation so a failed mutation can roll back.",
      capabilities: ["edit", "write"],
      constraints: [
        "the first snapshot of a path wins and later snapshots do not move the restore point",
      ],
      preconditions: ["a snapshot of the file exists before it is mutated"],
    },
    {
      name: "CommandRun",
      description: "A recorded run of a shell command and its outcome.",
      capabilities: ["bash"],
      constraints: [
        "a finished run with a nonzero exit code is failed evidence",
      ],
      preconditions: [
        "an allowing policy decision exists before the command runs",
        "the command has finished before its outcome is used as evidence",
      ],
    },
  ],
};
