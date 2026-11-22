# Remediation plan

Derived from [architecture-audit.md](architecture-audit.md), [implementation-status.md](implementation-status.md), and [implementation-evidence.md](implementation-evidence.md). Audit date 2026-11-18. Updated 2026-11-22. No source files were changed by the audit or by this plan.

This is a plan, not an implementation. Each batch ends with the same verification gate, and each fix names the code it changes. The ordering is driven by dependency, not by calendar.

## Status at HEAD

P0 and P1 are mostly done. P2 and P3 are partly done. The order is unchanged. The remaining work is:

1. Durable sessions and checkpoints.
2. Second provider adapter.
3. Headless entry point.
4. Credential transfer.

| Batch | Status      | Landed                                                                                                               | Open                                                                                            |
| ----- | ----------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| P0    | Mostly done | Deny-by-default approval parser, path containment, stop reason text, `ToolEntry` slots                               | Unified approval memory, remaining `as any` in `main.ts`                                        |
| P1    | Mostly done | Model, credential, filesystem, shell, and approval ports, required `Deps`, `ToolContext.fs` and `ToolContext.runner` | `SessionStore`, named unavailable-capability result                                             |
| P2    | Partial     | Adapters extracted, `CoreRuntime` reload, local shell fallback uses `bash`                                           | Lossless resume, checkpoints, second provider, credential transfer, non-Windows shell detection |
| P3    | Partial     | Doctor wired, markdown stub removed, targeted tests added, design module map updated                                 | Remaining test gaps, test global state, Windows-only test assumptions                           |

## Verification gate for every batch

1. `bun run check`
2. `bun run test`
3. One real one-shot task through the CLI (`morse "…"`) on an actual repository
4. `bun scripts/verify-auth.ts` and `bun scripts/verify-turn.ts` against the live account

Batch P0 additionally requires a manual approval check. `sed -i`, `env rm`, and `awk … > file` must each prompt, and a denial must prevent the child process from starting.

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
- Open. Add `SessionStore` for event append and snapshot load.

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
- Partial. Fill test gaps. Tests now cover model selection, SSE, runtime reload, summarising compaction, both non-`end_turn` stop reasons, the 401 retry, the TUI `reduce()`, and a real agent run against a fake backend. `index.test.ts` now calls `run()`. Direct tests for `platform.ts`, `parseArgs`, `doctor.ts`, and `tui/shell.tsx` remain absent.
- Open. Remove Windows-only test assumptions. `tools.test.ts` hardcodes a Git Bash path and uses PowerShell commands. Drive shell tests through the injected `CommandRunner` so they run anywhere.
- Open. Restore global state in `cli/hot.test.ts`. It still sets `session.turns` and `session.atLineStart` without a `finally` restore.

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
