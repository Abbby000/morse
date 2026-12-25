# Session recap (Phase H2)

Reconstructed from git only on 2026-12-03. No prior agent notes were used for this step.

## Base ref selection

- Requested order: `pre-refactor` tag, merge-base with `main`, first commit of the current branch.
- `pre-refactor` tag: absent (`git rev-parse -q --verify refs/tags/pre-refactor` -> exit 1).
- `handoff-start` tag: absent (same check -> exit 1).
- `git merge-base main HEAD` = `80edf3f` = `HEAD`. `main`, `origin/main`, `origin/HEAD` and `refactor/stack-grounding` all point to `80edf3f`; `git rev-list --left-right --count main...HEAD` -> `0 0`. Using merge-base would produce an empty timeline, so it was rejected as non-informative.
- Reflog evidence: `ba909fb 2026-11-30T15:46:39+01:00 checkout: moving from refactor/stack-grounding to master`, then `80edf3f ... merge refactor/stack-grounding: Fast-forward` and `Branch: renamed refs/heads/master to refs/heads/main`. `git rev-parse a42ce95^` = `ba909fb5b9136f83820b9da0175dd6b9ceec050b`.
- **Base ref used: `ba909fb`**, the parent of the first commit on `refactor/stack-grounding` (`a42ce95`). This is the branch's first commit in practical terms.

## Commits since base ref, oldest first

All commits authored by `martian_ <martian_@users.noreply.github.com>`. Dates are author dates (`%aI`). Paths are from `git log --name-status`.

### a42ce95 — 2026-12-02T12:18:18+01:00 — Unify agent folders and repair the stack verifier

Modified: `.agents/README.md`.
Added: `.agents/documentation/agent-hardening-plan.md`, `.agents/documentation/ARCHITECTURE.md`, `.agents/documentation/Interaction Surfaces One Foundation, Many Tranches.md`, `.agents/documentation/Latency and Token Efficiency for the Ontology-Driven Agent Framework.md`, `.agents/documentation/Risk Register and Mitigations for the Ontology-Driven Agent Framework.md`, `.agents/documentation/STACK-GROUNDING.md`, `.agents/documentation/verify-stack-lib.ts`, `.agents/documentation/verify-stack.ts`, `.agents/skills/agent-harness-engineering/SKILL.md`, `.agents/stack.facts.md`, `.agents/stack.manifest.json`, `.agents/work/00-stack-report.md`, `.agents/work/doc-issues.md`, `.agents/work/probes/stricter-import-scan.ts`, `.agents/work/probes/typescript-7-api.ts`, `.agents/work/test-accountability.md`, `scripts/verify-stack-lib.test.ts`, `scripts/verify-stack-lib.ts`, `scripts/verify-stack.test.ts`, `scripts/verify-stack.ts`.

### e49ab37 — 2026-12-02T12:22:57+01:00 — Gate stack verification in scripts, hooks and CI

Modified: `.agents/stack.facts.md`, `.agents/work/00-stack-report.md`, `.agents/work/doc-issues.md`, `.agents/work/test-accountability.md`, `.github/workflows/ci.yml`, `decisions.tsv`, `docs/generated-status.md`, `lefthook.yml`, `package.json`.

### 0c84795 — 2026-12-02T12:25:03+01:00 — Correct morsed status spacing assertion

Modified: `.agents/work/test-accountability.md`. Added: `apps/cli/src/tui/visual-polish.test.tsx`.

### 5c07fce — 2026-12-02T12:26:16+01:00 — Update interface gate to current transcript rendering

Modified: `.agents/work/test-accountability.md`, `verify-interface.ts (removed)`.

### 7f74e85 — 2026-12-02T12:28:55+01:00 — Bind Escape to interrupt and Ctrl+D to exit

Modified: `.agents/work/test-accountability.md`, `apps/cli/src/tui/input/index.ts`, `apps/cli/src/tui/input/input.test.ts`.

### 4e3782f — 2026-12-02T12:32:43+01:00 — Add a scripted provider for deterministic loop tests

Added: `.agents/work/parity-tracker.md`, `packages/core/src/providers/index.ts`, `packages/core/src/providers/scripted.test.ts`, `packages/core/src/providers/scripted.ts`.
Modified: `.agents/work/test-accountability.md`, `packages/core/package.json`, `packages/core/src/index.ts`, `packages/core/src/internal/agent.test.ts`.

### 9c6f62f — 2026-12-02T12:35:06+01:00 — Add claim and evidence ledger core

Added: `packages/core/src/verify/index.ts`, `packages/core/src/verify/types.ts`, `packages/core/src/verify/verify.test.ts`, `packages/core/src/verify/verify.ts`.
Modified: `.agents/work/parity-tracker.md`, `.agents/work/test-accountability.md`, `packages/core/package.json`, `packages/core/src/index.ts`.

### 0b938d7 — 2026-12-02T12:40:05+01:00 — Gate run completion on acceptance evidence

Modified: `.agents/work/parity-tracker.md`, `.agents/work/test-accountability.md`, `packages/core/src/index.ts`, `packages/core/src/internal/agent.test.ts`, `packages/core/src/internal/agent.ts`, `packages/core/src/internal/types.ts`.

### 2d053a5 — 2026-12-03T03:23:16+01:00 — Add deterministic eval harness with scripted-provider tasks

Added: `evals/agent-runner.ts`, `evals/runner.test.ts`, `evals/runner.ts`, `evals/tasks/index.ts`, `evals/tasks/smoke.ts`, `evals/types.ts`.
Modified: `.agents/work/parity-tracker.md`, `.agents/work/test-accountability.md`, `docs/generated-status.md`, `package.json`, `tsconfig.json`.

### 3902258 — 2026-12-03T03:27:30+01:00 — Add world model foundation to the ontology layer

Added: `packages/core/src/ontology/ids.ts`, `packages/core/src/ontology/index.ts`, `packages/core/src/ontology/types.ts`, `packages/core/src/ontology/world-model.test.ts`, `packages/core/src/ontology/world-model.ts`.
Modified: `.agents/work/parity-tracker.md`, `.agents/work/test-accountability.md`, `packages/core/package.json`, `packages/core/src/index.ts`.

### 2af00af — 2026-12-03T03:34:28+01:00 — Handle SIGTERM and SIGHUP in the TUI

Added: `apps/cli/src/tui/shell/signals.test.ts`, `apps/cli/src/tui/shell/signals.ts`.
Modified: `.agents/work/parity-tracker.md`, `.agents/work/test-accountability.md`, `apps/cli/src/tui/shell/shell-view.tsx`.

### df75f7a — 2026-12-03T03:40:18+01:00 — Restructure TUI shell layout with sidebar and content width

Added: `apps/cli/src/tui/content-width.tsx`, `apps/cli/src/tui/layout-alignment.test.tsx`, `apps/cli/src/tui/logo.test.ts`, `apps/cli/src/tui/logo.ts`, `apps/cli/src/tui/sidebar-width.test.ts`, `apps/cli/src/tui/sidebar-width.ts`.
Modified: `apps/cli/src/tui/components/approval.tsx`, `apps/cli/src/tui/components/chrome.tsx`, `apps/cli/src/tui/components/composer.tsx`, `apps/cli/src/tui/components/connect.tsx`, `apps/cli/src/tui/components/glyphs.test.tsx`, `apps/cli/src/tui/components/markdown.tsx`, `apps/cli/src/tui/components/phase.tsx`, `apps/cli/src/tui/components/tool-call-model.ts`, `apps/cli/src/tui/components/tool-call-view.tsx`, `apps/cli/src/tui/components/tool-group.tsx`, `apps/cli/src/tui/components/transcript.tsx`, `apps/cli/src/tui/shell/shell-view.tsx`, `apps/cli/src/tui/state-flow.test.ts`, `apps/cli/src/tui/state.ts`, `apps/cli/src/tui/transcript-window.test.ts`, `apps/cli/src/tui/transcript-window.ts`, `apps/cli/src/tui/tui.test.tsx`, `apps/cli/src/tui/types.ts`, `apps/cli/src/tui/verify-render-layer.ts`, `apps/cli/src/tui/viewport.test.ts`, `apps/cli/src/tui/viewport.ts`, `packages/ui/src/glyphs.ts`, `packages/ui/src/theme.test.ts`, `packages/ui/src/theme.ts`.

### 4ba2d5d — 2026-12-03T03:48:13+01:00 — Queue type-ahead input during TUI runs

Added: `apps/cli/src/tui/input/type-ahead.test.ts`.
Modified: `.agents/work/parity-tracker.md`, `.agents/work/test-accountability.md`, `apps/cli/src/tui/components/composer.tsx`, `apps/cli/src/tui/input/index.ts`, `apps/cli/src/tui/input/input.test.ts`, `apps/cli/src/tui/state-flow.test.ts`, `apps/cli/src/tui/state.ts`, `apps/cli/src/tui/types.ts`.

### 80edf3f — 2026-12-03T03:53:55+01:00 — Highlight fenced code blocks by language

Added: `apps/cli/src/tui/components/code-highlight.test.ts`, `apps/cli/src/tui/components/code-highlight.ts`.
Modified: `.agents/work/parity-tracker.md`, `.agents/work/test-accountability.md`, `apps/cli/src/tui/components/markdown.tsx`.

## Uncommitted changes at intake

- `git status --porcelain=v1 --untracked-files=all` at H0: clean (no output).
- The only untracked file after H0 is `.agents/work/LOCK`, created by this intake session at `2026-12-03T04:47:39+01:00` with label `SESSION-INTAKE poteto-delegate`.
- No `index.lock` was present. `bun --version` -> `1.4.4`.

## Concurrency observations (H0)

- No `.agents/work/LOCK` and no `.agent/work/LOCK` existed at intake; the active directory is `.agents/` (plural).
- All tracked and untracked files under the repo share an identical mtime of `2026-12-03 04:29:55`, consistent with a bulk copy or checkout, not individual live edits.
- Three `codex.exe` processes started at 04:41:32 and 04:42:37 from a `cmd.exe` parent. They are an `app-server --listen unix://` daemon and a `pid-update-loop`; none write to this repo. No `index.lock`, no uncommitted changes, and no git activity after 03:53:55 were observed. They were treated as harness daemons, not competing work. This is an inference, not a verified fact about their owner.
