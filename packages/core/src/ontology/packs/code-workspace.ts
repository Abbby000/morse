import { CORE_PACK, type OntologyPack } from "./core";

export const CODE_WORKSPACE_PACK: OntologyPack = {
  name: "code-workspace",
  extends: CORE_PACK.name,
  entityTypes: [
    {
      name: "File",
      description:
        "A workspace file identified by its canonical path and current hash.",
      capabilities: ["is resolved by canonical path"],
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
      capabilities: [
        "authorizes an edit checked against the hash at read time",
      ],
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
      capabilities: ["restores snapshotted files after a failed mutation"],
      constraints: [
        "the first snapshot of a path wins and later snapshots do not move the restore point",
      ],
      preconditions: ["a snapshot of the file exists before it is mutated"],
    },
    {
      name: "CommandRun",
      description: "A recorded run of a shell command and its outcome.",
      capabilities: ["supplies command evidence for a claim"],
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
