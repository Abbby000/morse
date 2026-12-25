# 00 Orientation (Phase 0)

Date 2026-12-03. Extends the earlier orientation work without redoing it. Source: a full read-only source-tree audit plus my own verification. Cite paths, not memory.

## Module table

Line counts include blank lines. "Tests" counts `*.test.ts(x)` files in the directory.

| Path                                 | Role                                                            | Key imports                                                         | Files / tests | Lines | Core or optional     |
| ------------------------------------ | --------------------------------------------------------------- | ------------------------------------------------------------------- | ------------- | ----: | -------------------- |
| `packages/core/src`                  | Public engine barrel                                            | All core submodules                                                 | 3 / 1         |   222 | core                 |
| `packages/core/src/capabilities`     | Grants and capability ids                                       | local                                                               | 5 / 1         |   117 | core                 |
| `packages/core/src/context`          | Context fragments and token estimate                            | `../internal/priority`                                              | 4 / 1         |    80 | core                 |
| `packages/core/src/internal`         | Agent loop, kernel state, journal, retry, model choice, runtime | `../kernel`, `../skills`, `../verify`, `../ports`, `zod`, `node:fs` | 21 / 10       |  3603 | core                 |
| `packages/core/src/internal/events`  | Event writer and retry scopes                                   | `../ports/model`                                                    | 3 / 1         |   181 | core                 |
| `packages/core/src/internal/tools`   | Six built-in tools, path sandbox, Zod schemas                   | `zod`, `../ports/fs`                                                | 14 / 4        |  1872 | core                 |
| `packages/core/src/kernel`           | Phase state machine                                             | `./types`                                                           | 4 / 1         |   110 | core                 |
| `packages/core/src/ontology`         | Entity graph and stale receipt rule                             | local                                                               | 5 / 1         |   293 | core, thin candidate |
| `packages/core/src/ports`            | Host dependency interfaces                                      | `../internal/types`                                                 | 7 / 0         |   201 | core                 |
| `packages/core/src/prompt`           | Priority ordered system prompt                                  | `../internal/priority`                                              | 4 / 1         |    57 | core                 |
| `packages/core/src/providers`        | Scripted provider for evals                                     | `../ports/model`                                                    | 3 / 1         |   163 | core                 |
| `packages/core/src/sandbox`          | Path, command, network and limit checks                         | `node:path`                                                         | 4 / 1         |   112 | core                 |
| `packages/core/src/skills`           | Parse, select and render skills                                 | `./parse`, `./registry`                                             | 7 / 2         |   158 | core                 |
| `packages/core/src/verify`           | Claims, evidence, mutations, completion status                  | `./types`                                                           | 4 / 1         |   200 | core                 |
| `packages/ui/src`                    | Terminal styling, theme, barrel                                 | local                                                               | 15 / 7        |  1906 | optional library     |
| `packages/ui/src/markdown`           | Streaming markdown parser                                       | local                                                               | 8 / 1         |  1875 | optional library     |
| `packages/ui/src/tools`              | Tool call summaries and groups                                  | local                                                               | 6 / 0         |   430 | optional library     |
| `packages/connect/src`               | Provider manager, encrypted keys, SQLite store                  | `@morse/core`, `node:*`, `zod`, `drizzle-orm`                       | 17 / 5        |  3328 | host default         |
| `packages/connect/src/model-adapter` | Stable `ModelProvider` wrapper                                  | `@morse/core`                                                       | 4 / 1         |   163 | host default         |
| `packages/connect/src/protocols`     | Eight provider adapters and SSE handling                        | `fetch`, `node:child_process`                                       | 9 / 1         |  1767 | host default         |
| `packages/connect/src/store`         | SQLite schema, migrations, mappers                              | `bun:sqlite`, `drizzle-orm`                                         | 3 / 0         |   936 | host default         |
| `packages/adapters/codex/src`        | Codex auth, model catalog, streaming turns                      | `@morse/core`, `fetch`                                              | 10 / 4        |  1478 | host default         |
| `packages/adapters/local/src`        | Node filesystem, shell runner, file sessions                    | `node:child_process`, `node:fs`                                     | 8 / 3         |   556 | host default         |
| `apps/cli/src`                       | Args, approval, doctor, skills, record, entry point             | all packages, `node:*`                                              | 38 / 16       |  4384 | host                 |
| `apps/cli/src/tui`                   | Reducer, state, input, terminal, views                          | `@morse/core`, `@morse/ui`                                          | 49 / 23       |  5819 | host                 |
| `apps/cli/src/tui/components`        | Ink components                                                  | `ink`, `react`, `string-width`, `@morse/ui`                         | 20 / 6        |  2349 | host                 |
| `apps/cli/src/tui/input`             | Key, slash, command and approval reducer                        | `@morse/ui/format`, `../state`                                      | 16 / 10       |  2192 | host                 |
| `apps/cli/src/tui/shell`             | Ink bootstrap, hooks, shell view                                | `ink`, `react`, `@morse/core/errors`                                | 13 / 4        |  1474 | host                 |
| `apps/server/src`                    | HTTP server, sessions, routing, SSE                             | `Bun.serve`, `@morse/core`, connect                                 | 10 / 2        |  1435 | host                 |
| `evals`                              | Eval runner and agent bridge                                    | `@morse/core`, `@morse/core/providers`                              | 4 / 1         |   198 | optional             |
| `evals/tasks`                        | Smoke task set                                                  | `../types`                                                          | 2 / 0         |    46 | optional             |
| `scripts`                            | Gates, verifiers, docs generation, probes                       | `node:*`, app sources                                               | 23 / 5        |  2942 | optional             |

## Import graph

Allowed edges are declared in `architecture.json:3-113`. Core denies UI, CLI, Connect, both adapters, `ink` and `react` at `architecture.json:41-49`. UI declares no package dependencies at `architecture.json:8-15`. CLI denies deep imports of core, connect and adapters at `architecture.json:60-66`. Server allows core, connect and adapters at `architecture.json:77-83`.

Actual cross-package edges:

- CLI imports all five packages. `apps/cli/src/main.ts:6-22,40`; `apps/cli/src/agents.ts:10-28`.
- Server imports core at `apps/server/src/index.ts:1`, connect and adapters at `apps/server/src/sessions.ts:9-15`.
- Connect imports core only. `packages/connect/src/manager.ts:4,14`; `packages/connect/src/domain.ts:1`.
- Adapters import core only. `packages/adapters/local/src/runner.ts:3-4`; `packages/adapters/codex/src/provider.ts:1,12`.
- UI imports no packages. `packages/ui/src/index.ts:1-56`.
- Core production imports no `@morse/*` package. Its only external dependency is `zod`, declared at `packages/core/package.json:22-24`.

No static runtime cycle was found. Four type-only cycles exist and are erased under `verbatimModuleSyntax` (`tsconfig.json:12`):

- `packages/core/src/internal/types.ts:11` <-> `packages/core/src/internal/tools/index.ts:10`.
- `packages/core/src/ports/runner.ts:1-2` <-> `packages/core/src/internal/types.ts:8-9`.
- `packages/connect/src/types.ts:10` <-> `packages/connect/src/store/database.ts:23`.
- `apps/cli/src/tui/shell/bootstrap.tsx:15` <-> `apps/cli/src/tui/shell/shell-view.tsx:27`.

Boundary violations and gaps:

- Core tests import adapter packages not declared in `packages/core/package.json:22-24`. `packages/core/src/internal/agent.test.ts:18-28`; `packages/core/src/internal/tools/tools.test.ts:14-18`. The exemptions at `scripts/check-boundaries.ts:87-92` and `scripts/verify-stack.ts:283` permit this.
- CLI TUI reaches a core internal through `@morse/core/errors`, which maps to `packages/core/src/internal/errors.ts` at `packages/core/package.json:10`. `apps/cli/src/tui/shell/use-run.ts:2`; `apps/cli/src/doctor.ts:20`; `apps/cli/src/model-catalog.ts:2`. Allowed by `scripts/check-boundaries.ts:23`.
- Scripts import app source: `verify-interface.ts (removed):9`, `check-font.ts (removed):13`. `scripts/check-boundaries.ts:10-12` only scans apps and packages, so these reverse edges are ungated.
- The allowlist entry `@morse/connect/types` at `scripts/check-boundaries.ts:31` has no matching export in `packages/connect/package.json:5-7`.

## Filesystem, process and network touchpoints

Filesystem in production code: `packages/core/src/internal/tools/paths.ts:1`; `packages/core/src/internal/runtime.ts:1,58,80,91`; `packages/core/src/sandbox/policy.ts:1`; `packages/adapters/local/src/fs.ts:7`; `packages/adapters/local/src/platform.ts:1`; `packages/adapters/local/src/session-store.ts:8`; `packages/adapters/codex/src/auth.ts:1`; `packages/connect/src/crypto.ts:14,65`; `packages/connect/src/store/database.ts:1-2,124`; `packages/connect/src/protocols/opencode-server.ts:2`; `apps/cli/src/main.ts:4,107`; `apps/cli/src/skills.ts:1`; `apps/cli/src/hot.ts:1`; `apps/cli/src/record.ts:1-2`; `apps/cli/src/resume.ts:1`; `apps/cli/src/doctor.ts:15-16,426`; `apps/server/src/sessions.ts:1`. All `scripts/verify-*.ts`, `check-*.ts` and `generate.ts` use `node:fs`. At least 30 test files write temporary files.

Processes: `packages/adapters/local/src/runner.ts:1-2,45,79` (`spawn` and Windows kill child); `packages/connect/src/protocols/opencode-server.ts:1,70` and `apps/cli/src/model-catalog.ts:1,38,45` (`execFileSync`/`spawnSync` of `opencode`); `scripts/generate.ts:1,66`; `scripts/verify-stack.ts:185` (`Bun.spawnSync`) and `:45-46` (`Bun.semver`). Signal and `process.exit` sites: `apps/cli/src/main.ts:50,64-77,83-94,103,123,161,316`; `apps/cli/src/args.ts:104-105,132-133`; `apps/cli/src/repl.ts:17,22,112`; `apps/server/src/main.ts:7,11-12`.

Network: `packages/adapters/codex/src/provider.ts:67,41,129`; `packages/connect/src/protocols/shared.ts:94,133`; `packages/connect/src/protocols/opencode-server.ts:145,325`; `apps/cli/src/doctor.ts:114`; `apps/server/src/index.ts:27` (`Bun.serve`); `apps/server/src/http.ts:27-68,70-116` (SSE); `scripts/smoke-server.ts:14,27,34,37`. No first-party `WebSocket`, `node:net`, `node:http` or `node:https` import.

This directly contradicts the target rule in `ARCHITECTURE.md:878-887`: filesystem, process and network access are scattered across core, connect, adapters, apps and scripts, not confined to one runtime module.

## How the loop, context, providers and TUI work

Loop: `apps/cli/src/main.ts:1` parses args at `:50`, builds `Deps` via `apps/cli/src/agents.ts:41-78`, creates the agent at `main.ts:205-223`. The loop is `packages/core/src/internal/agent.ts:282-467`: context budget check at `:340-359`, provider call at `:361`, assistant text at `:368-377`, tool dispatch at `:394-446`. `dispatch` at `:212-230` builds `ToolContext` from ports. Tool validation and capability checks are at `packages/core/src/internal/tools/index.ts:100-143`. Kernel transitions at `agent.ts:287,404,443,462`, defined at `packages/core/src/kernel/create-kernel.ts:19-54`. Events flow through `packages/core/src/internal/events/journal.ts:37-91`.

Context: `packages/core/src/internal/context.ts:10-26` tracks the last input token count; `estimateTokens` at `:28-45` uses characters divided by four; `planCompaction` at `:72-91` keeps whole user groups; `digest` at `:94-115` builds the summarizer transcript. The agent computes a percentage at `agent.ts:190-195`; when over budget, `agent.ts:350-358` calls a low-effort summary turn and falls back to truncation.

Providers: the port is `packages/core/src/ports/model.ts`. `ensureReady` at `agent.ts:107-118`; `requestOnce` at `:158-188`; credential retry at `packages/core/src/internal/request.ts:28-74`. Default provider is `packages/adapters/codex/src/provider.ts:19-161`. Connect wraps eight adapters in `packages/connect/src/model-adapter/adapter.ts` and selects in `packages/connect/src/registry.ts`. Evals use `packages/core/src/providers/scripted.ts`.

TUI: `apps/cli/src/tui/app.ts:1-2` re-exports `startInkTui`; `main.ts:252-293` chooses it and passes the agent and approval bridge. `apps/cli/src/tui/shell/bootstrap.tsx:32-64` calls Ink `render`; `shell-view.tsx:35-96` owns state and the abort controller; `use-run.ts:24-99` runs the agent and routes events into `reduce` at `state.ts`. Approval travels through the bridge at `use-run.ts:87-94` to the approver at `main.ts:265-275`. The client holds the agent object in-process. There is no socket, no separate client process, and no protocol boundary.

Server: `apps/server/src/main.ts:3-12`; `apps/server/src/index.ts:14-48`; routes at `apps/server/src/router.ts:42-120`. Evals: `evals/runner.ts:52-59` builds a temp workspace and calls `evals/agent-runner.ts:29-61`.

## Stray files, generated output, undeclared imports, missing scripts

- `node_modules/@morse/cli` is a broken junction to `packages/cli`, which does not exist. The CLI is at `apps/cli` (`package.json:5-9`). Recursive scans fail on this path.
- `dist/` is empty and ignored by `.gitignore:2`. No unignored build output was found. `dist/morse.exe` is absent.
- `docs/generated-modules.md`, `docs/generated-status.md` and `scripts/boundary-rules.generated.ts` were reported stale by `bun run docs:check`. Their working-tree mtime changed to 04:49:26 during my own `docs:check` run; `git diff` shows no content change, only line-ending normalization. I did not restore them.
- Undeclared imports exist only in tests: core tests import adapters not declared in `packages/core/package.json:22-24` (`agent.test.ts:18-28`, `tools.test.ts:14-18`), and the gates explicitly exempt this.
- `react-devtools-core` at `apps/cli/package.json:17` has no source import; it is an optional Ink peer.
- `@morse/connect/types` at `scripts/check-boundaries.ts:31` is stale.
- No project script referenced by a config is missing. Foreign skill docs under `.agents/skills/dsh-doc/templates/package-reference.md:83` reference paths that do not exist here.
- `decisions.tsv:13,17` point to old `packages/cli/` and `packages/server/` paths; `decisions.tsv:27,98,102` point to local Temp files.

Concurrency note: 51 untracked skill directories under `.agents/skills/` appeared during this session from the harness skill injection reported in the system update. They are not repo edits by a competing agent. The LOCK I created at 04:47 remains valid for my work.

## Existing safety machinery

Constraint and policy code: sandbox checks at `packages/core/src/sandbox/policy.ts:9-57` with a default policy that allows everything at `packages/core/src/sandbox/types.ts:8-13`; capability registry at `packages/core/src/capabilities/registry.ts:11-36` and gate at `packages/core/src/internal/tools/index.ts:113-125`; shell approval classifier at `packages/core/src/internal/approval.ts:112-126,128-192,262-272` and CLI approver at `apps/cli/src/approve.ts:93-173`; kernel phase rules at `packages/core/src/kernel/create-kernel.ts:3-8`; journal and retry reset at `packages/core/src/internal/events/journal.ts:32-90`; retry policy at `packages/core/src/internal/request.ts:7-8,28-74`; repeated-call loop guard at `packages/core/src/internal/agent.ts:69-71,394-411`; trust and stale-receipt check at `packages/core/src/ontology/world-model.ts:80-97`.

Checkpoints do exist: `packages/core/src/ports/session.ts:3-26` defines `SessionCheckpoint` and `SessionStore`; save and restore are at `packages/core/src/internal/agent.ts:120-156`, with the final save at `:461-465`. Completion evidence is wired at `agent.ts:292-310` and `:413-441`. The claim and evidence ledger is at `packages/core/src/verify/types.ts:1-35` and `verify.ts:8-71`.

Gates: `lefthook.yml:3-23` and `.github/workflows/ci.yml:15-21`; boundary checker at `scripts/check-boundaries.ts:136-204`; module checker at `scripts/check-modules.ts:25-46`; stack checker at `scripts/verify-stack.ts:181-296`; behavior verifiers `verify-interface.ts`, `verify-connect.ts`, `verify-opencode.ts`, `smoke-server.ts`; generated-doc check at `scripts/generate.ts:195-201` and `scripts/docs.test.ts`.

## Strength bar S1-S11

Scores use the repo as it is now, not as the notes describe it.

| ID  | Item                                                                                                                      | Score   | Evidence                                                                                                                                                                                                                                                                                                                                                         |
| --- | ------------------------------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | Layering enforced mechanically; no filesystem or process access outside one runtime module                                | Partial | Boundaries and module checks exist (`scripts/check-boundaries.ts:136-204`, `check-modules.ts:25-46`, `bun run boundaries` passes), but the declared graph permits CLI to reach `@morse/core/errors` and scripts to import app source, and filesystem/process access is spread across at least 18 production files listed above. No single runtime module owns it |
| S2  | Single policy choke point covering every action, plugins and adapters                                                     | Partial | Capability gate at `packages/core/src/internal/tools/index.ts:113-125`; approval at `internal/approval.ts:112-126`; but no proof that every action, adapter and plugin passes one point, and the default sandbox policy allows all (`sandbox/types.ts:8-13`)                                                                                                     |
| S3  | Explicit versioned protocols, schema-defined, validated at boundary, contract tests and golden transcripts; standards ADR | Missing | No Session or Execution protocol interface or version handshake. `ARCHITECTURE.md:388-400` lists commands and events only as design. ADR evaluation of JSON-RPC 2.0, JSON Schema, semver, MCP and LSP has not been done; those options are UNVERIFIED here                                                                                                       |
| S4  | Deterministic core with scripted provider, fault injection, invariant tests                                               | Partial | Scripted provider and tests exist (`packages/core/src/providers/scripted.ts`, `.test.ts`). No fault-injection suite and no tests that try to violate the 13 invariants                                                                                                                                                                                           |
| S5  | Typed error taxonomy with model-readable and user-readable messages                                                       | Partial | `MorseError` exists at `packages/core/src/internal/errors.ts` and is exported at `packages/core/package.json:10`. No taxonomy with both message forms was found                                                                                                                                                                                                  |
| S6  | Structured ledger, replay, token and latency attribution                                                                  | Partial | In-memory claim/evidence ledger at `packages/core/src/verify/verify.ts:8-71`; JSONL journal at `packages/core/src/internal/events/journal.ts:37-91`. No replay proof, token attribution or latency attribution                                                                                                                                                   |
| S7  | Security: trust labels, secret handling, sandbox and remote auth plans                                                    | Partial | `TrustLabel` and `Provenance` at `packages/core/src/ontology/types.ts:20-23`; injection defense test at `world-model.test.ts:15`; encrypted key store at `packages/connect/src/crypto.ts`. No injection suite, secret scanning, sandbox plan or authentication for remote surfaces                                                                               |
| S8  | CLI launcher, long-lived kernel, thin disposable TUI over local socket with measured budgets                              | Missing | CLI starts the TUI in-process (`package.json:20`, `main.ts:252-293`). `apps/server` is a separate HTTP/SSE process, not a socket-attached kernel. No benchmark harness or budgets                                                                                                                                                                                |
| S9  | Governance: ADRs in decisions.tsv, manifests synced, hooks and CI gates, code owners                                      | Partial | `decisions.tsv`, `modules.json`, `architecture.json`, hooks and CI exist. `docs:check` reports stale generated files; checker cannot pass in this workspace; no `CODEOWNERS` was found                                                                                                                                                                           |
| S10 | Extensibility: domain packs and adapters through the same policy gate                                                     | Partial | Capability registry and adapters exist. No pack loader, no proof that adapters pass the same gate, no pack eval requirement enforced                                                                                                                                                                                                                             |
| S11 | Docs and code stay in sync, checked by a script                                                                           | Partial | `scripts/generate.ts:195-201` and `scripts/docs.test.ts` check generated docs, but they currently report stale files; manifests have no proven passing check in this workspace                                                                                                                                                                                   |

No item is fully Met. Missing: S3 and S8. Partial: S1, S2, S4, S5, S6, S7, S9, S10, S11. Every Missing or Partial item becomes a requirement in Phase 1.
