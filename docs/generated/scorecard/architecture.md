# Upgrade scorecard: architecture

30 new, 30 baseline of 30 target patches.

| ID  | Patch                                                       | Evidence                                                                   | Status   |
| --- | ----------------------------------------------------------- | -------------------------------------------------------------------------- | -------- |
| A01 | required Deps injection                                     | `packages/core/src/agent/types.ts`                                         | baseline |
| A02 | ModelProvider port                                          | `packages/core/src/ports/model.ts`                                         | baseline |
| A03 | provider-neutral model selection                            | `packages/core/src/agent/model-selection.ts`                               | baseline |
| A04 | CredentialSource port                                       | `packages/core/src/ports/credentials.ts`                                   | baseline |
| A05 | ApprovalGate port                                           | `packages/core/src/ports/approval.ts`                                      | baseline |
| A06 | SessionStore port                                           | `packages/core/src/ports/session.ts`                                       | baseline |
| A07 | CLI composition root                                        | `apps/cli/src/agents.ts`                                                   | baseline |
| A08 | host supplied tool list                                     | `apps/cli/src/main.ts`                                                     | baseline |
| A09 | Codex wire adapter                                          | `packages/adapters/codex/src/provider.ts`                                  | baseline |
| A10 | local fs and shell adapters                                 | `packages/adapters/local/src/runner.ts`                                    | baseline |
| A11 | path containment gate                                       | `packages/core/src/tools/paths.ts::resolveInside`                          | baseline |
| A12 | deny-by-default approval parser                             | `packages/core/src/agent/approval.ts::needsApproval`                       | baseline |
| A13 | shared approval pattern memory                              | `apps/cli/src/approve.ts::matchesPattern`                                  | baseline |
| A14 | TUI approval coordinator                                    | `apps/cli/src/tui/approval.ts::createApprovalCoordinator`                  | baseline |
| A15 | approval bridge into shared gate                            | `apps/cli/src/approval-bridge.test.ts`                                     | baseline |
| A16 | server cwd boundary gate                                    | `apps/server/src/index.ts`                                                 | baseline |
| A17 | package import boundary script                              | `scripts/check-boundaries.ts`                                              | baseline |
| A18 | unavailable capability as named result                      | `packages/core/src/tools/index.ts`                                         | baseline |
| A19 | typed error taxonomy                                        | `packages/core/src/agent/errors.ts::MorseError`                            | baseline |
| A20 | auth retry and transient retry                              | `packages/core/src/agent/agent.ts::createAgent`                            | baseline |
| A21 | atomic checkpoint writes list prune                         | `packages/adapters/local/src/session-store.ts`                             | baseline |
| A22 | agent checkpoint and restore queue                          | `packages/core/src/agent/agent.ts`                                         | baseline |
| A23 | opaque continuation round trip                              | `apps/cli/src/classic/resume.ts`                                           | baseline |
| A24 | decision tools bound to checkpoint                          | `packages/connect/src/decisions/decision-tools.ts`                         | baseline |
| A25 | instance scoped core reload                                 | `packages/core/src/agent/runtime.ts`                                       | baseline |
| A26 | reloadable agent snapshot and resume                        | `apps/cli/src/agents.ts`                                                   | baseline |
| A27 | renderer hot swap preserves state                           | `apps/cli/src/hot.ts`                                                      | baseline |
| A28 | provider protocol registry                                  | `packages/connect/src/protocols/index.ts`                                  | baseline |
| A29 | secret-free credential refs                                 | `packages/connect/src/connections/manager.ts`                              | baseline |
| A30 | headless server composition                                 | `apps/server/src/main.ts`                                                  | baseline |
| A31 | pure composer view extracted behind a testable boundary     | `apps/cli/src/tui/composer-view.ts::composerView`                          | done     |
| A32 | hot reload watcher injected behind SourceWatcher            | `packages/core/src/agent/runtime.ts::SourceWatcher`                        | done     |
| A33 | usage text separated from CLI dispatch                      | `apps/cli/src/usage.ts::usageText`                                         | done     |
| A43 | table layout math extracted into pure helpers               | `apps/cli/src/tui/components/table-width.ts::clipCell`                     | done     |
| A44 | provider errors carry a typed HTTP status                   | `packages/core/src/agent/errors.ts::status`                                | done     |
| A45 | one transient-error predicate drives retries                | `packages/core/src/agent/errors.ts::isTransientError`                      | done     |
| A46 | NUL bytes are rejected at the path boundary                 | `packages/core/src/tools/paths.ts::resolveInside`                          | done     |
| A47 | model slug lookup trims surrounding whitespace              | `packages/core/src/agent/model-selection.ts::resolveModel`                 | done     |
| A48 | context budget ignores a negative headroom                  | `packages/core/src/agent/model-selection.ts::contextBudget`                | done     |
| A49 | context tracker clamps negative token counts                | `packages/core/src/context/compaction.ts::createContextTracker`            | done     |
| A50 | posix shell path rejects embedded arguments                 | `packages/adapters/local/src/platform.ts::posixShellPath`                  | done     |
| A51 | SSE parser normalizes lone carriage returns                 | `packages/adapters/codex/src/sse.ts::normalizeSseText`                     | done     |
| A52 | catalog model mapping extracted with clamped context window | `packages/adapters/codex/src/models.ts::toModelInfo`                       | done     |
| A53 | catalog errors carry a typed HTTP status                    | `packages/adapters/codex/src/models.ts::status`                            | done     |
| A54 | jwt expiry rejects malformed and non-finite claims          | `packages/adapters/codex/src/auth.ts::jwtExpiry`                           | done     |
| A55 | tool registry rejects duplicate names                       | `packages/core/src/tools/index.ts::createToolRegistry`                     | done     |
| A56 | filesystem error taxonomy covers ENOTDIR and ELOOP          | `packages/core/src/tools/textfile.ts::describeFsError`                     | done     |
| A57 | text restore never writes a BOM twice                       | `packages/core/src/tools/textfile.ts::restoreText`                         | done     |
| A58 | master key env accepts strict base64url only                | `packages/connect/src/connections/crypto.ts::loadMasterKey`                | done     |
| A59 | encrypted credentials validate their cipher components      | `packages/connect/src/connections/crypto.ts::decodeSealed`                 | done     |
| A60 | stable call signatures distinguish undefined from null      | `packages/core/src/agent/agent.ts::stableStringify`                        | done     |
| A61 | scorecard evidence is checked by one rerunnable script      | `scripts/upgrade-score.ts::checkEvidence`                                  | done     |
| A41 | pure wheel decoder separated from the React input hook      | `apps/cli/src/tui/shell/wheel.ts::WheelDirection`                          | done     |
| A40 | CLI parses and exposes unknown flags as boundary data       | `apps/cli/src/args.ts::unknownFlags`                                       | done     |
| A34 | OpenCode hybrid protocol fallback adapter                   | `packages/connect/src/protocols/opencode-hybrid.ts::opencodeHybridAdapter` | done     |
| A35 | OpenCode server protocol adapter                            | `packages/connect/src/protocols/opencode-server.ts::opencodeServerAdapter` | done     |
| A36 | architecture.json as the boundary rule source               | `architecture.json::"packages"`                                            | done     |
| A37 | generated boundary rules replace hand-maintained lists      | `scripts/boundary-rules.generated.ts::BoundaryRule`                        | done     |
| A38 | documentation consistency test                              | `scripts/docs.test.ts::markdownFiles`                                      | done     |
| A39 | CLI and server live under the apps workspace                | `apps/cli/package.json`                                                    | done     |
