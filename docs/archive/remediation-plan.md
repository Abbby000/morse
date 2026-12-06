# Remediation plan

Derived from [architecture-audit.md](architecture-audit.md), [implementation-status.md](implementation-status.md), and [implementation-evidence.md](implementation-evidence.md). Audit date 2026-11-18. Updated 2026-11-30. No source files were changed by the audit or by this plan.

The batches below record the audit-era plan. Each batch ends with a verification gate, and each fix names the code it changes. The ordering is driven by dependency, not by calendar.

## Current disposition

Phases 1 through 4 are executed. Phase 1 removed duplication and fixed approval parsing, recorder lifetime, tool-event order, and transcript selection. Phase 2 made connect own one model, credentials, and catalog path and added the approval coordinator. Phase 3 split large modules behind unchanged entrypoints. Phase 4 made `architecture.json` the single manifest and generated boundary rules and status docs. See [implementation-status.md](implementation-status.md) for the component matrix and `docs/decisions.tsv` for the evidence trail.

## Audit-era status at HEAD

The original plan listed four open items. The current tree addresses durable sessions, the headless entry point, and credential transfer. Connect supplies the second-provider path through protocol adapters that feed one model catalog.

| Batch | Status | Landed                                                                                                                                                                                                                                                                                                                                 | Open                                                                                                            |
| ----- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| P0    | Done   | Deny-by-default approval parser, path containment, stop reason text, `ToolEntry` slots, and one approval coordinator with shared pattern memory                                                                                                                                                                                        | None known                                                                                                      |
| P1    | Done   | Model, credential, filesystem, shell, and approval ports, required `Deps`, `ToolContext.fs` and `ToolContext.runner`, `SessionStore` port and file-backed store, named unavailable-capability tool result, agent/CLI/server checkpoint wiring, opaque-continuation checkpoint/resume proof, richer lifecycle (ids, list/restore/prune) | None (closed by tests in `agent.test.ts`, `session-store.test.ts`, `server.test.ts`)                            |
| P2    | Done   | Adapters extracted, `CoreRuntime` reload, local shell fallback uses `bash`, Windows command abort uses `taskkill` for process trees, non-Windows shell uses `$SHELL`/bash fallback, server sessions restore from disk, connect supplies one `RemoteDeps` path for model, credentials, and catalog, credential refs export/import       | No known gaps; covered by `host-deps.test.ts`, `manager.test.ts`, and `verify-connect.ts`                       |
| P3    | Done   | Doctor wired, markdown stub removed, targeted tests added, design module map updated, `hot.test.ts` restores global state, recorder closes explicitly, verify scripts resolve model from `MORSE_MODEL`, `tools.test.ts` uses the resolved shell, `parseArgs` extracted and tested                                                      | Historical audit snapshots still use their original wording; current status lives in `implementation-status.md` |

## Verification gate for every batch

1. `bun run check`
2. `bun run test`
3. `bun run boundaries`
4. `bun run docs:check`
5. `bun run verify-connect`
6. `bun run verify-opencode`
7. `bun run build`

A live account check still uses `bun scripts/verify-auth.ts` and `bun scripts/verify-turn.ts`. Batch P0 additionally requires a manual approval check. `sed -i`, `env rm`, and `awk … > file` must each prompt, and a denial must prevent the child process from starting.

---

## P0. Security and correctness

Do this first. These fixes are independent of the port work, and they must land before any cloud or embedded runtime exists.

| Status | Finding                                                                                    | Fix                                                                                                                                                                                                                                                                                                                                                                             | Files                                                                      | Proof                                                                                   |
| ------ | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Done   | Approval bypass. `sed -i`, `awk … > file`, `env rm -rf …`, and `find -delete` auto-approve | Replace the command-word allowlist with deny-by-default parsing. Split on shell operators and redirections or substitutions. Reject any segment containing `>`, `>>`, `$()`, backticks, or `<(`. Add a mutating-flag denylist (`-i`, `-delete`, `-exec`, `-o`). Treat `env`, `nice`, `time`, and similar wrappers by classifying the command they wrap, not the wrapper itself. | `packages/core/src/internal/approval.ts`, `needsApproval`, `splitSegments` | `approval.test.ts` covers each bypass, and `tools.test.ts` proves a denial never spawns |
| Done   | No path containment                                                                        | Replace `resolve(cwd, args.path)` with cwd-scoped resolution that rejects `..` escapes, absolute paths, and symlinks leaving the root. Apply to every file tool.                                                                                                                                                                                                                | `tools/read.ts`, `tools/edit.ts`, `tools/list.ts`, `tools/write.ts`        | Tests for absolute path, `../secret`, and a symlink out of cwd return errors            |
| Open   | Three divergent approval memories. Core allowlist, CLI pattern, TUI exact string           | One `ApprovalGate` in core with pattern memory. Classic and TUI both call it. Delete `remembered.current` in the TUI.                                                                                                                                                                                                                                                           | `core/internal/approval.ts`, `cli/approve.ts`, `cli/tui/shell.tsx`         | The same "allow `bun test` once" behaviour through both UIs                             |
| Done   | `turn_limit` and `context_limit` return empty text                                         | Return the last assistant text with the explicit stop reason. Render the reason as a system line rather than only in the status line.                                                                                                                                                                                                                                           | `agent.ts` lines 225 and 280, `cli/render.ts` line 46, `cli/tui/state.ts`  | Loop test with `maxTurns: 1` asserts non-empty text and the reason                      |
| Open   | Type escape hatches                                                                        | Map CLI `Options` into real `StartTuiOptions`. Type hot tool slots as `ToolEntry[]`, not `Tool[]`.                                                                                                                                                                                                                                                                              | `cli/main.ts`, `core/internal/runtime.ts`                                  | `bun run check` with no `as any` around those calls                                     |

Why `env` matters. `env` was in `READ_ONLY_COMMANDS`, and `commandWord` skipped leading assignments, so `env rm -rf …` was classified as the allowlisted command `env` and ran without asking. The same shape applied to `find … -exec` and `sed -i`.

---

## P1. Foundation with defaults

Introduce interfaces without changing behaviour. `createAgent` gains a `Deps` object supplied by the host. The CLI builds one through `createAgentDeps`. This batch is mostly done.

```ts
type Deps = {
  model: ModelProvider;
  credentials: CredentialSource;
  models: ModelCatalog;
  fs: FileSystem;
  shell: CommandRunner;
  approval: ApprovalGate;
  shellKind: ShellKind;
  tools: readonly ToolEntry[];
  instructions: (shell: ShellKind) => string;
};

createAgent(config: AgentConfig): Agent
```

- Done. Extend `ToolContext` with `fs` and `runner`. Tools no longer import `node:fs` or `node:child_process`.
- Open. Add an explicit `CapabilityUnavailable` result. An embedded host without a terminal gets a tool failure the model can react to, never a silent fallback to another environment.
- Done. Derive `ModelProvider` from the existing `TurnRequest` and `TurnOutput` shapes. No generic model API was invented.
- Done. `CredentialSource` reuses the `TokenSource` shape with `access` and `invalidate`.
- Partial. `packages/core/src/ports/session.ts` defines `SessionStore` and `SessionCheckpoint` (history plus optional cwd/model/effort). `packages/adapters/local/src/session-store.ts` provides a file-backed store with atomic writes. `createAgent` loads a checkpoint on first run when history is empty, saves after completed runs, and saves on reset/resume. CLI accepts `--session <file>` and wires `createFileSessionStore`. Server accepts `sessionDir`/`MORSE_SESSION_DIR`, restores session files on startup, and persists session metadata/history through the agent store. A full checkpoint lifecycle and lossless replay of opaque reasoning remain open.

Files. `core/internal/types.ts`, `core/internal/agent.ts`, `tools/*.ts`, `core/src/ports/`.

This was the critical batch. P2 did not start before the ports landed.

---

## P2. Move environment code behind the ports

Relocate code rather than rewriting it. Tests move with the code they test. This batch is partial.

| Status  | Finding                                                                                                                       | Fix                                                                                                                                                                                                          | Files                                                                       |
| ------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| Done    | Core wired to Codex and to one OS                                                                                             | Move `provider.ts`, `sse.ts`, `models.ts`, and `auth.ts` into `adapters/codex/`. Move shell detection and process spawning into `adapters/local/`. `baseUrl` and `authFile` are adapter options.             | as listed                                                                   |
| Done    | `hot` was a mutable module singleton shared by every agent in the process                                                     | Replace mutable slots with per-agent dependencies. Keep `--watch` by rebuilding the agent between turns. History moves through `Agent.snapshot()` and `resume()`.                                            | `core/internal/hot.ts` deleted, `core/internal/runtime.ts`, `cli/agents.ts` |
| Partial | Non-Windows shell resolution is broken. `resolveShell()` returns `"git-bash"` everywhere, but the `bash.exe` fallback is gone | Let `CommandRunner` own the executable path and detect it in the local adapter. Finish platform detection for non-Windows hosts.                                                                             | `adapters/local/platform.ts`, `adapters/local/runner.ts`                    |
| Open    | Lossy resume drops reasoning, continuations, summaries, and unfinished calls                                                  | Add a checkpoint artefact carrying `continuation`, `summary`, and real call ids. Keep the JSONL event fold as the human-readable fallback.                                                                   | `cli/resume.ts`, `cli/record.ts`, new `SessionStore`                        |
| Open    | No task or checkpoint model                                                                                                   | Implement `SessionStore` append and snapshot. Add `CheckpointStore` only when a long-running task actually needs restart recovery.                                                                           | new port, `adapters/headless/`                                              |
| Open    | Credential portability absent                                                                                                 | Export credential references such as `{ kind: "secret-store", id }`, never token material. Keep the compare-and-swap write-back intact inside the Codex adapter so the Codex CLI sharing guarantee survives. | `packages/adapters/codex/src/auth.ts`, new export and import module         |
| Open    | No provider independence                                                                                                      | Add one second `ModelProvider` adapter and run the same loop tests against both. If that proves costly, fix the port shape instead of adding special cases.                                                  | `adapters/<provider>/`                                                      |

Deployment stays a composition concern. Execution location is the injected fs and shell adapters. The interaction interface is the `onEvent` consumer and entry point. Lifecycle is who owns the agent and its `SessionStore`. No `LocalAgent`, `CloudAgent`, or `EmbeddedAgent` classes.

---

## P3. Documentation, diagnostics, and tests

This batch is partial.

- Done. Wire `--doctor` into `parseArgs` and the command router in `cli/main.ts`.
- Done. Resolve the `markdown.ts` stub. Deleted it and keep `parseMarkdown` in `@morse/ui`.
- Done. Update `docs/design.md` and `README.md`. Compaction, the default UI, and the provider injection reversal are recorded. The design module map now names the files moved into adapters.
- Done. Fill test gaps. Tests now cover model selection, SSE, runtime reload, summarising compaction, both non-`end_turn` stop reasons, the 401 retry, the TUI `reduce()`, a real agent run against a fake backend, `parseArgs`, `platform.ts`, `doctor.ts`, the approval bridge, TUI shell export/import commands, and connect host deps. `main.ts` approval wiring is covered transitively by `createApprover` tests and the TUI shell driver tests; direct tests can be added only if behavior changes.
- Partial. Remove Windows-only test assumptions. `tools.test.ts` now runs against the resolved shell and no longer hardcodes a Git Bash path. Platform shell detection has direct tests. Some fixtures and docs still mention PowerShell or Git Bash explicitly.
- Done. `cli/hot.test.ts` restores `session.turns` and `session.atLineStart` in `finally`. `record.test.ts` closes the recorder instead of sleeping.

---

## Explicitly do not change

These are working and already the right shape. Do not rewrite them to fit a theoretical design.

- The public API. `createAgent`, `run(prompt, { onEvent, signal })`, `reset`, `resume`, and `snapshot`.
- The atomic `{ kind: "tool_round", call, result }` history item.
- The single-Zod-schema-per-tool pattern in `tools/index.ts`.
- The exhaustive `never` switch in `cli/render.ts`.
- The single-flight, compare-and-swap token write-back in `packages/adapters/codex/src/auth.ts`.
- The core and CLI package boundary enforced by `exports`.

## Sequencing constraint

P0 before any cloud or embedded exposure. P1 before P2.

Remaining order. Durable sessions and checkpoints come first. The second provider adapter comes next at the end of P2. The headless entry point follows, so the headless surface is written against a proven port. Credential export design can wait until a real secret store exists, but it must not be replaced by copying token material into an export file.
