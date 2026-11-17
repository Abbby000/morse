# Remediation plan

Derived from [architecture-audit.md](architecture-audit.md) and [implementation-status.md](implementation-status.md). Audit date: 2026-11-18. No source files were changed by the audit or by this plan.

This is a plan, not an implementation. Each batch ends with the same verification gate, and each fix names the code it changes. The ordering is driven by dependency, not by calendar.

## Verification gate for every batch

1. `bun run check`
2. `bun run test`
3. One real one-shot task through the CLI (`morse "…"`) on an actual repository
4. `bun scripts/verify-auth.ts` and `bun scripts/verify-turn.ts` against the live account

Batch P0 additionally requires a manual approval check: `sed -i`, `env rm`, and `awk … > file` must each prompt, and a denial must prevent the child process from starting.

---

## P0 — Security and correctness

Do this first. These fixes are independent of the port work, and they must land before any cloud or embedded runtime exists.

| Finding                                                                                          | Fix                                                                                                                                                                                                                                                                                                                                                                              | Files                                                                                               | Proof                                                                                 |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Approval bypass: `sed -i`, `awk … > file`, `env rm -rf …`, `find -delete` currently auto-approve | Replace the command-word allowlist with deny-by-default parsing. Split on shell operators **and** redirections/substitutions. Reject any segment containing `>`, `>>`, `$()`, backticks, or `<(`. Add a mutating-flag denylist (`-i`, `-delete`, `-exec`, `-o`). Treat `env`, `nice`, `time`, and similar wrappers by classifying the command they wrap, not the wrapper itself. | `packages/core/src/internal/approval.ts` — `needsApproval`, `splitSegments`, `READ_ONLY_COMMANDS`   | Add cases to `approval.test.ts` for each bypass; assert a denied command never spawns |
| No path containment                                                                              | Replace `resolve(cwd, args.path)` with a cwd-scoped resolution that rejects `..` escapes, absolute paths, and symlinks leaving the root. Apply to all three file tools.                                                                                                                                                                                                          | `tools/read.ts:24`, `tools/edit.ts:24`, `tools/list.ts:30` (later moved into the `FileSystem` port) | Tests for absolute path, `../secret`, and a symlink out of cwd all return errors      |
| Three divergent approval memories (core allowlist, CLI pattern, TUI exact string)                | One `ApprovalGate` in core with pattern memory; classic and TUI both call it. Delete `remembered.current` in the TUI.                                                                                                                                                                                                                                                            | `core/internal/approval.ts`, `cli/approve.ts`, `cli/tui/ink-app.tsx:81,107`                         | The same "allow `bun test` once" behaviour through both UIs                           |
| `turn_limit` and `context_limit` return empty text                                               | Return the last assistant text with the explicit stop reason; render the reason as a system line rather than only in the status line.                                                                                                                                                                                                                                            | `agent.ts:225,280`, `cli/render.ts:46`, `cli/tui/ink-app.tsx:532`                                   | Loop test with `maxTurns: 1` asserts non-empty text and the reason                    |
| Type escape hatches                                                                              | Map CLI `Options` into real `StartTuiOptions`; type hot tool slots as `ToolEntry[]`, not `Tool[]`.                                                                                                                                                                                                                                                                               | `cli/main.ts:166-176`, `core/internal/hot.ts:20,98`                                                 | `bun run check` with no `as any` around those calls                                   |

Why `env` matters: `env` is in `READ_ONLY_COMMANDS`, and `commandWord` skips leading assignments, so `env rm -rf …` is classified as the allowlisted command `env` and runs without asking. The same shape applies to `find … -exec` and `sed -i`.

---

## P1 — Foundation: ports with defaults

Introduce interfaces without changing behaviour. `createAgent` gains an optional `deps` object; every default points at today's implementation. The CLI must run identically after this batch.

```ts
type Deps = {
  model: ModelProvider;        // streamTurn(TurnRequest) -> TurnOutput
  credentials: CredentialSource;
  fs: FileSystem;              // read / write / lstat / list, cwd-scoped
  shell: CommandRunner;        // run(command, opts), abortable
  approval: ApprovalGate;
  session: SessionStore;       // append events, load snapshot
};

createAgent(config: AgentConfig & { deps?: Partial<Deps> }): Agent
```

- Extend `ToolContext` with `fs` and `runner`; tools stop importing `node:fs` and `node:child_process`.
- Add an explicit `CapabilityUnavailable` result. An embedded host without a terminal gets a tool failure the model can react to, never a silent fallback to another environment.
- Derive `ModelProvider` from the existing `TurnRequest`/`TurnOutput` shapes. Do not invent a generic model API.
- `CredentialSource` can reuse the existing `TokenSource` shape (`access`, `invalidate`) unchanged.

Files: `core/internal/types.ts`, `core/internal/agent.ts:45-153`, `tools/*.ts`, new `core/src/ports/`.

This is the critical batch. P2 must not start before it lands, or dependencies get injected into a core that still imports Node modules directly.

---

## P2 — Move environment code behind the ports

Relocate code rather than rewriting it. Tests move with the code they test.

| Finding                                                                                                                                       | Fix                                                                                                                                                                                                                                                | Files                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Core wired to Codex and to one OS                                                                                                             | Move `provider.ts`, `sse.ts`, `models.ts`, `auth.ts` into `adapters/codex/` (model + credentials); move shell detection and process spawning into `adapters/local/`. Make `baseUrl` and `authFile` adapter config instead of `AgentConfig` fields. | as listed; `platform.ts:49` endpoint constant moves with the Codex adapter |
| `hot` is a mutable module singleton shared by every agent in the process                                                                      | Replace mutable slots with instance-scoped `deps`. Keep `--watch` by rebinding a factory that produces fresh adapter instances, not global function slots.                                                                                         | `core/internal/hot.ts`, `cli/hot.ts`, `agent.ts`                           |
| Non-Windows shell resolution is broken (`resolveShell()` returns `"git-bash"` everywhere, `shellInvocation` falls back to literal `bash.exe`) | Let `CommandRunner` own the executable path and detect it in the local adapter. Delete the `bash.exe` fallback.                                                                                                                                    | `platform.ts:20-41`, `adapters/local/`                                     |
| Lossy resume drops reasoning, continuations, summaries, and unfinished calls                                                                  | Add a checkpoint artefact carrying `continuation`, `summary`, and real call ids. Keep the JSONL event fold as the human-readable fallback.                                                                                                         | `cli/resume.ts`, `cli/record.ts`, new `SessionStore`                       |
| No task/checkpoint model                                                                                                                      | Implement `SessionStore` append + snapshot. Add `CheckpointStore` only when a long-running task actually needs restart recovery.                                                                                                                   | new port, `adapters/headless/`                                             |
| Credential portability absent                                                                                                                 | Export credential _references_ such as `{ kind: "secret-store", id }`, never token material. Keep the compare-and-swap write-back intact inside the Codex adapter so the Codex CLI sharing guarantee survives.                                     | `auth.ts` in adapter, new export/import module                             |
| No provider independence                                                                                                                      | Add one second `ModelProvider` adapter and run the same loop tests against both. If that proves costly, fix the port shape instead of adding special cases.                                                                                        | `adapters/<provider>/`                                                     |

Deployment stays a composition concern: execution location is the injected fs/shell adapters, interaction interface is the `onEvent` consumer and entry point, lifecycle is who owns the agent and its `SessionStore`. No `LocalAgent`, `CloudAgent`, or `EmbeddedAgent` classes.

---

## P3 — Documentation, diagnostics, and tests

- **Wire `--doctor`** into `parseArgs` and the command router in `cli/main.ts:32-93`. The implementation in `cli/doctor.ts` is complete but unreachable.
- **Resolve `markdown.ts`**: implement the stream state machine or delete it together with the type-only reference in `cli/session.ts:2,65`. Do not leave a typed stub.
- **Update `docs/design.md`**: compaction now summarises, the default interactive UI is Ink, and record the deliberate reversal of the "provider injection rejected" decision with the reason. Update `README.md`'s renderer description.
- **Fill test gaps** with direct tests for `models.ts`, `sse.ts`, `platform.ts`, `summarize`, both non-`end_turn` stop reasons, the 401 retry in `agent.ts:127-134`, `parseArgs`, `doctor.ts`, and the TUI `reduce()`. Replace `index.test.ts`'s two `typeof` assertions with a real `run()` call.
- **Remove Windows-only test assumptions**: `tools.test.ts` hardcodes a Git Bash path and uses PowerShell commands; drive shell tests through the injected `CommandRunner` so they run anywhere.
- **Restore global state in `cli/hot.test.ts`**, which currently sets `session.turns` and `session.atLineStart` without a `finally` restore.

---

## Explicitly do not change

These are working and already the right shape. Do not rewrite them to fit a theoretical design:

- The public API: `createAgent`, `run(prompt, { onEvent, signal })`, `reset`, `resume`.
- The atomic `{ kind: "tool_round", call, result }` history item.
- The single-Zod-schema-per-tool pattern in `tools/index.ts`.
- The exhaustive `never` switch in `cli/render.ts`.
- The single-flight, compare-and-swap token write-back in `auth.ts`.
- The core/CLI package boundary enforced by `exports`.

## Sequencing constraint

P0 before any cloud or embedded exposure. P1 before P2. The second provider adapter (end of P2) before adding a headless API entry point, so the headless surface is written against a proven port. Credential export design can wait until a real secret store exists, but it must not be replaced by copying token material into an export file.
