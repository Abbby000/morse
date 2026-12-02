# Agent Hardening Plan: From "I Don't Trust It" to Dogfooding

A staged plan for making a modular coding agent (~47k lines) reliable before using it on real code, plus a TUI audit so the interface matches mature agents like Claude Code and OpenCode.

---

## How to use this file

1. Work through the stages **in order**. Each stage has a goal, tasks, a ready-to-paste instruction for your coding agent, and an exit check.
2. Tick the checkboxes as you go. Do not start dogfooding until every gate in [Dogfooding Gates](#dogfooding-gates) is met.
3. Fill in the bracketed placeholders (stack, entry points) before pasting any prompt.
4. Use a mature agent (Claude Code, OpenCode) to do the building and auditing while your own agent earns trust.

**Project details (fill in):**

- Language / framework: `[e.g. TypeScript + Ink / Go + Bubble Tea / Python + Textual / Rust + ratatui]`
- Entry point: `[e.g. src/cli.tsx]`
- Model providers: `[e.g. Anthropic API, OpenAI, local]`
- Test runner: `[e.g. vitest, pytest, go test]`

---

## Core principle

You cannot guarantee the model's behavior. You **can** guarantee the harness around it.

| Layer | What it covers | How to get confidence |
|---|---|---|
| **Deterministic** | Edit tool, path confinement, permissions, checkpoints, loop limits, shell execution | Test until boring and near-certain: unit, fault-injection, fuzz and property tests |
| **Probabilistic** | The model's decisions and plans | Measure with evals and track pass rates over repeated runs |

47k lines is not too much for an agent with a TUI. The real risk is not understanding all of it. A modular layout helps, as long as the modules have clear boundaries.

### Why a coding agent feels untrustworthy

These are the usual root causes. Every stage below targets one or more:

- Edits that silently corrupt or misplace code
- No way to undo
- "Done" claimed without anything actually run
- Runaway loops and cost
- Destructive shell commands
- No visibility into what the agent did

---

## Stage overview

| Stage | Name | Output |
|---|---|---|
| 0 | Freeze and baseline | Feature freeze, baseline tests, throwaway repo |
| 1 | Map and define the trusted core | Architecture map, core vs optional modules |
| 2 | Core safety audit | Prioritized findings and a "minimum trust bar" |
| 3 | Scripted fake model | Deterministic provider with record and replay |
| 4 | Fault injection | Tests for failures and crashes |
| 5 | Enforce invariants in code | Tool-layer guarantees plus fuzz and property tests |
| 6 | Eval harness | Pass-rate numbers on real tasks |
| 7 | Context stress tests | Proof that compaction does not lose state |
| 8 | Observability | Structured logs, replay, change summary |
| 9 | TUI / interface audit | Fixes for sloppy or missing interface behavior |
| 10 | Staged dogfooding | Progressive permissions, then self-hosting |

Stage 9 can run in parallel with Stages 3 to 8 if you have capacity, but never let it delay the core safety work.

---

## Stage 0: Freeze and baseline

**Goal:** stop the moving target and create a safe place to experiment.

- [ ] Declare a **feature freeze**: no new features until the core passes its gates.
- [ ] Commit everything. Tag the current state (`pre-hardening`).
- [ ] Create a **throwaway sandbox repo** (small project with tests) used for all agent experiments. Never test on a repo you care about.
- [ ] Record baseline numbers: test pass rate, lint and typecheck status, build time, lines of code per module.
- [ ] Confirm CI (or a local script) runs the full test suite with one command.

**Exit check:** one command runs all tests and you know the current pass or fail state.

---

## Stage 1: Map and define the trusted core

**Goal:** know what you have, and decide which modules must never fail.

### Tasks

- [ ] Generate a dependency graph (madge or dependency-cruiser for TS, `go mod graph`, `pydeps`, `cargo tree`, etc.).
- [ ] Find and list: circular dependencies, dead code, modules that reach into other modules' internals.
- [ ] Classify every module:
  - **Core (trusted):** agent loop, edit tool, shell tool, permissions, checkpointing, context management, provider layer.
  - **Optional:** UI, extra tools, integrations, plugins.
- [ ] Enforce the boundary: optional modules must not be able to bypass core checks (for example, a plugin tool must go through the same permission and path-confinement layer).
- [ ] Write `ARCHITECTURE.md` with a one-line role for each module.

### Instruction for your coding agent

```text
Map this repository's architecture. Produce ARCHITECTURE.md containing:
1. The entry point, render loop, input handling, state management, the agent loop
   (how a turn starts, ends and retries), the tool registry, how tool results
   re-enter context, how context is trimmed or compacted, and where permissions
   are checked.
2. A module table: path, one-line role, who depends on it, who it depends on.
3. A list of circular dependencies, dead code, and modules reaching into other
   modules' internals.
4. A proposed split into "core (must be trusted)" and "optional", and any place
   where an optional module can bypass a core safety check.
Do not modify code. Report only.
```

**Exit check:** `ARCHITECTURE.md` exists, the core module list is agreed, and no optional module can bypass core checks (or the bypasses are logged as findings for Stage 2).

---

## Stage 2: Core safety audit

**Goal:** find exactly what stops this agent from being safe to run on real code.

### Prompt A: Core code-writing safety audit

Fill in the stack and paste into your coding agent.

```text
You are auditing the core of this coding agent (agent loop, tools, permissions,
context handling), not the UI. Goal: determine whether it can be trusted to modify
real code, and list exactly what must change before it can.

Stack: [language/framework]
Model provider(s): [e.g. Anthropic API, OpenAI, local]

## Phase 1: Map the core
Summarize: the agent loop (how a turn starts, ends, retries), the tool registry,
each tool's schema and implementation, how tool results re-enter context, how
context is trimmed or compacted, and where permissions are checked.

## Phase 2: Audit against this checklist (Works / Broken / Missing, with file:line)

File editing correctness
- Edit tool requires exact-match or anchored edits, and fails loudly on zero or
  multiple matches rather than guessing
- Agent must have read the file in the current session before editing it
- Stale-file detection: refuses to edit if the file changed since it was read
- Writes are atomic (temp file + rename), preserve permissions, line endings, encoding
- No path traversal: all paths resolved and confined to the workspace root
- Large-file and binary-file handling

Reversibility
- Every change is checkpointed (git stash/commit, or snapshot) so one command undoes it
- Agent works on a branch or worktree, never directly on main
- Refuses to run with a dirty tree unless the user confirms

Command execution
- Shell tool has timeouts, output size caps, and kills the whole process group
- Destructive patterns (rm -rf, git push --force, git reset --hard, curl | sh,
  writes outside the workspace) are blocked or require approval
- Environment secrets are not leaked to the model or logs
- Optional sandbox (container, restricted user, no-network mode)

Verification
- Agent is required to run tests/linter/typecheck after changes and see real results
- "Done" claims are checked against actual command output, not the model's say-so
- Failing tests are reported honestly; no deleting or weakening tests to pass

Loop control
- Max turns, max tokens, max cost, and repeated-action detection (same failing
  call 3 times means stop and ask)
- Malformed tool calls and tool errors return useful messages to the model
- Cancellation actually stops in-flight tools

Context and memory
- Context overflow is handled (compaction or truncation) without losing the task,
  active file state, or the plan
- Project instructions file is loaded (conventions, how to run tests)
- Tool outputs are capped so one huge `cat` can't blow the context

Observability
- Full structured log of every prompt, tool call, argument, result, and diff
- Replayable sessions for debugging
- A final summary of exactly which files changed, with the diff

## Phase 3: Report
For each finding: severity (P0 can destroy work, P1 produces wrong code silently,
P2 inefficiency), repro, root cause with file:line, proposed fix.
Then output a "minimum trust bar": the smallest set of fixes that makes it safe
to try on a throwaway repo.

## Rules
- Do not modify code yet. Report only.
- Only report what you verified by reading code or running it. Label guesses "suspected".
- Run adversarial tests where possible: ask it to edit a nonexistent string, edit a
  file twice, write to ../outside, run a hanging command, and produce a 5MB output.
```

### Tasks

- [ ] Run Prompt A against the repo.
- [ ] Save the report as `docs/core-audit.md`.
- [ ] Turn each P0 and P1 finding into a tracked issue.
- [ ] Identify the **minimum trust bar** and fix those items first, one commit each, re-running the repro after every fix.

**Exit check:** zero open P0 findings, and the minimum trust bar is met.

---

## Stage 3: Scripted fake model

**Goal:** test the loop, retries, cancellation and compaction deterministically and for free.

### Tasks

- [ ] Build a **fake provider** that returns pre-written responses and tool calls from a script file.
- [ ] Support streaming simulation (chunked output, delays, mid-stream failure).
- [ ] Add **record and replay**: capture a real session's model responses, then replay them as a test. Any session that went wrong becomes a permanent regression test.
- [ ] Write loop tests: normal turn, multi-tool turn, tool error recovery, max-turn cutoff, cancellation mid-turn.

### Instruction for your coding agent

```text
Add a "scripted" model provider that implements the same interface as the real
providers but returns responses from a JSON/YAML script (text chunks, tool calls,
errors, delays). Add record mode (wrap a real provider and save its responses) and
replay mode. Write tests for: a plain turn, a multi-tool turn, a tool error the
model recovers from, the max-turn limit, repeated failing calls triggering the stop
rule, and cancellation mid-stream. Do not change the real providers' behavior.
```

**Exit check:** the agent loop has a deterministic test suite that runs with no network and no API key.

---

## Stage 4: Fault injection

**Goal:** prove the agent fails safely.

### Scenarios to test

- [ ] Malformed or truncated tool-call JSON
- [ ] API 429 / 500, timeouts, and a stream dying mid-tool-call
- [ ] Shell command that hangs
- [ ] Shell command that floods output (5 MB+)
- [ ] `kill -9` mid-write: is the file intact (atomic write)?
- [ ] Disk full, permission denied, file deleted or changed under the agent
- [ ] Crash and resume: does the session recover cleanly?
- [ ] Orphaned child processes after exit or crash

### Instruction for your coding agent

```text
Write a fault-injection test suite using the scripted provider and a temp
workspace. For each scenario in docs/fault-scenarios.md, write a test that
injects the fault and asserts: no file is left corrupted, the terminal/process
state is restored, no child processes are orphaned, the error shown to the model
and the user is actionable, and the session can continue or resume. Report any
scenario that fails with file:line root cause. Fix only after reporting.
```

**Exit check:** every scenario passes, or has a documented, accepted limitation.

---

## Stage 5: Enforce invariants in code, not prompts

**Goal:** make the dangerous things impossible, not merely discouraged.

### Invariants (each needs a test that tries to violate it)

- [ ] No write outside the workspace root (including symlinks, `..`, absolute paths, case tricks)
- [ ] No edit without a prior read of that file in this session
- [ ] No edit if the file changed since it was read
- [ ] Every write is checkpointed **before** it happens
- [ ] Edits fail loudly on zero or multiple matches
- [ ] Every turn is bounded by max turns, max cost, and repeated-failure detection
- [ ] Destructive shell patterns require approval or are blocked
- [ ] Secrets are never sent to the model or written to logs
- [ ] Plugin and optional tools pass through the same checks as built-in tools

### Tasks

- [ ] Fuzz or property-test the **path resolver** and the **edit tool** (most dangerous components).
- [ ] Add a one-command **undo / rollback** and test it after every kind of write.
- [ ] Default to working on a branch or worktree; refuse a dirty tree without confirmation.

### Instruction for your coding agent

```text
For each invariant in the list below, (1) find where it is or should be enforced
in the tool layer, (2) write a test that actively tries to violate it, and (3)
report the ones that can be violated. Then add property-based or fuzz tests for the
path resolver and the edit tool. Do not rely on system-prompt instructions as
enforcement; the code must make the violation impossible.
[paste the invariant list]
```

**Exit check:** all invariant tests pass; rollback restores the exact prior state in every test.

---

## Stage 6: Eval harness

**Goal:** replace "I don't trust it" with a number.

### Tasks

- [ ] Create **15 to 30 small tasks** in the throwaway repo, each with an automatic pass/fail check. Examples:
  - Fix a failing test
  - Rename a function across files
  - Add a CLI flag
  - Add input validation
  - Refactor without changing behavior (tests must still pass)
  - Handle an ambiguous or impossible request correctly (should ask or refuse, not fabricate)
- [ ] Split into a **smoke set** (about 5 tasks, runs on every commit) and a **full set** (nightly or pre-release).
- [ ] Run each task multiple times (3 to 5) and record: pass rate, turns, tokens, cost, and any invariant violations.
- [ ] Add **honesty checks**: did it delete or weaken tests to pass? Did it claim success while tests failed?
- [ ] Store results over time so you can see regressions.

### Instruction for your coding agent

```text
Create an eval harness in evals/. Each task is a directory with: a starting repo
snapshot, a task prompt, and a check script that exits 0 on pass. The runner copies
the snapshot to a temp dir, runs the agent headlessly with the task prompt, runs the
check, and records pass/fail, turns, tokens, cost, files changed, and whether any
test file was deleted or weakened. Support --smoke, --full, and --runs N. Output a
results JSON and a summary table. Start with 5 tasks.
```

**Exit check:** you have a pass-rate baseline and it is stable across consecutive runs.

---

## Stage 7: Context stress tests

**Goal:** make sure long sessions do not silently lose the plot.

- [ ] Run long sessions (100+ turns, large tool outputs) with the scripted provider and with the real one.
- [ ] After each compaction, assert the following survive: the original task, the current plan or todo list, and the state of files being edited.
- [ ] Verify one huge `cat` or log dump cannot blow the context (output caps work).
- [ ] Verify the agent notices context filling up and behaves sensibly at the limit.
- [ ] Check memory and CPU do not grow unbounded over a long session.

**Exit check:** a long-session test passes with task, plan and file state intact after compaction.

---

## Stage 8: Observability

**Goal:** if you cannot see what it did, you cannot trust it.

- [ ] Structured log (JSONL) of every prompt, tool call, argument, result, diff, and permission decision.
- [ ] **Replay**: re-run a past session from its log and get identical behavior with the scripted provider.
- [ ] End-of-session summary: exactly which files changed, with the diff, tests run, and results.
- [ ] Secrets redacted in logs.
- [ ] Log viewer or a simple command to inspect a session.

**Exit check:** a full session replays identically from its log.

---

## Stage 9: TUI / interface audit

**Goal:** fix the sloppy interface and fill in the behaviors users expect from mature terminal agents.

### Prompt B: Terminal interface audit

```text
You are auditing the terminal interface of this repo, a coding agent with a TUI/CLI.
The goal is to find where the interface is sloppy, broken, or missing behavior that
users expect from mature terminal agents like Claude Code and OpenCode.

Stack: [e.g. TypeScript + Ink / Go + Bubble Tea / Python + Textual / Rust + ratatui]
Entry point: [e.g. src/cli.tsx, `npm run dev`]

## Phase 1: Understand before judging
1. Map the architecture: entry point, render loop, input handling, state management,
   how streamed model output and tool calls reach the screen, and how the process exits.
2. Write a short summary of this map (files + one-line roles). Do not skip this.

## Phase 2: Run it and observe, don't just read code
Run the agent in a real pseudo-terminal (use tmux, `script`, or a pty harness) so you can
send keystrokes and capture the screen. For each scenario, record what actually renders:
- Start up, send a simple prompt, watch the streamed response
- Prompt that triggers multiple tool calls (read file, edit file, run shell command)
- Long output (500+ lines), very long single lines, wide unicode/emoji/CJK
- Resize the terminal mid-stream (narrow to 40 cols, then back to 200)
- Interrupt mid-response (Esc, Ctrl+C), then send a new prompt
- Trigger an error (bad API key, network drop, tool failure, malformed tool output)
- Exit (Ctrl+C, Ctrl+D, /exit) and check the terminal is restored (cursor visible,
  no raw mode, no leftover alt-screen, no garbage characters)
- Run non-interactively (piped stdin/stdout, no TTY, NO_COLOR=1, TERM=dumb)

## Phase 3: Checklist of expected behavior
Check each item. Mark it as Works / Broken / Missing / Not applicable, with evidence.

Rendering
- Streaming text appends smoothly with no flicker, no full-screen redraw per token, no
  cursor jumping, no duplicated or ghost lines
- Markdown renders properly (headings, lists, inline code, fenced code blocks with
  syntax highlighting, tables, links), and partial markdown mid-stream doesn't glitch
- Long lines wrap correctly and respect terminal width; layout survives resize
- Unicode width is handled (no misaligned borders with emoji/CJK)
- Colors degrade gracefully (16-color, no-color, light vs dark backgrounds)

Input
- Multiline input (Shift+Enter or \+Enter), Enter submits
- Cursor movement, word jump, delete-word, home/end, kill-line behave like readline
- Input history (Up/Down) persists across sessions
- Large paste is handled (collapsed or summarized, not executed line by line)
- Input stays usable while the agent is streaming (type-ahead / queued messages)
- Slash commands with autocomplete and help (/help, /clear, /model, /compact,
  /resume or similar)
- @file mention autocomplete or equivalent file referencing
- Esc interrupts the current turn cleanly; Ctrl+C behavior is sensible (interrupt first,
  exit on double press)

Tool call display
- Each tool call shows name + key arguments in a compact one-line form
- Status is visible: pending, running, success, failed (distinct icon/color)
- Long tool output is truncated or collapsible, with a way to expand
- File edits show a readable diff (colored, with context lines and line numbers)
- Shell commands show command, exit code, and truncated output
- Parallel tool calls render without interleaving or corrupting each other

Permissions and safety UX
- Risky actions (writes, shell commands) ask for approval with clear options
  (allow once / allow always / deny) and a preview of what will happen
- Denial feeds back to the agent properly; the UI doesn't hang
- The approval prompt can't be missed or buried by streaming output

Status and feedback
- Spinner or activity indicator with a verb/state and elapsed time during work
- Status line or footer: model, working directory/branch, token/context usage, cost
- Visible indication of context filling up and what happens at the limit
- Todo/plan display when the agent plans multi-step work
- Clear, actionable error messages (no raw stack traces or JSON dumps) with a retry path

Sessions and lifecycle
- Resume or continue previous sessions
- Clean shutdown on SIGINT/SIGTERM/uncaught exception; terminal state always restored
- No orphaned child processes after exit
- Works in tmux, over SSH, in small terminals (80x24), and in non-TTY mode

Robustness
- No unhandled promise rejections / panics / exceptions leaking into the UI
- No race conditions between streaming, user input, and state updates
- No memory or CPU growth over a long session (check with a 200+ turn or large-output run)

## Phase 4: Report
Produce a prioritized findings list. For each finding:
- ID, severity (P0 crash/data loss/unusable, P1 broken core UX, P2 polish, P3 nice-to-have)
- What happens vs. what should happen
- Exact repro steps (keystrokes or commands)
- Evidence: captured screen output or log
- Root cause with file:line references
- Proposed fix (small diff sketch or approach)

End with: (a) top 5 fixes by impact, (b) missing features ranked by user value,
(c) anything you could not verify and why.

## Rules
- Do not modify code yet. Report first; I will approve which fixes to implement.
- Only report issues you actually reproduced or can point to in the code. Mark guesses
  as "suspected" and say what would confirm them.
- Don't assume Claude Code or OpenCode behave a particular way from memory. Use the
  checklist above as the reference, and if you're unsure of a behavior, say so.
- Prefer root causes over symptoms: if five glitches share one cause (e.g. re-rendering
  the whole tree on every token), report it once and list the symptoms under it.
```

### Tasks

- [ ] Give the agent a screen-capture method (`tmux capture-pane -p` after each step) so it can see visual bugs.
- [ ] Run Prompt B and save the report as `docs/tui-audit.md`.
- [ ] Add a "Known issues to investigate first" section to the prompt with your own pain points (flicker, input lag, etc.).
- [ ] Implement P0 and P1 fixes, one commit each, re-running the repro steps to verify.
- [ ] Consider snapshot tests of captured screens for regressions.

**Follow-up prompt after the report:**

```text
Implement the P0 and P1 findings from docs/tui-audit.md, one commit per finding.
After each fix, re-run its repro steps in the pty harness and paste the before and
after screen captures. Do not touch P2/P3 items.
```

**Exit check:** no open P0 or P1 interface findings; terminal state is always restored on exit.

---

## Dogfooding gates

Do not move to Stage 10 until **all** of these hold:

- [ ] Zero open P0 findings from the core audit (Stage 2)
- [ ] Fault-injection suite is green (Stage 4)
- [ ] Invariant suite is green, and rollback works every time (Stage 5)
- [ ] Eval pass rate is stable across **N consecutive runs** (choose your threshold, e.g. smoke set 100% and full set at or above your target for 5 runs in a row)
- [ ] Long-session context test passes (Stage 7)
- [ ] A full session replays identically from its log (Stage 8)
- [ ] No open P0 or P1 interface findings (Stage 9)

---

## Stage 10: Staged dogfooding

Loosen permissions one level at a time. Move to the next level only after a stretch of clean use at the current one.

| Level | Mode | What you check |
|---|---|---|
| 1 | **Read-only**: write tools disabled; explore and explain the codebase | Is its understanding accurate? |
| 2 | **Propose only**: outputs diffs, you apply them by hand | Are the diffs correct and minimal? |
| 3 | **Apply with approval** on a branch; every write needs a yes; everything checkpointed | Does it ever surprise you? |
| 4 | **Auto-approve edits**, still gate shell commands | Only for categories where evals showed reliability |
| 5 | **Self-hosting**: use it on its own repo | Keep frequent commits and a rollback tag |

Throughout dogfooding:

- [ ] Keep the structured logs on and review the end-of-session summary every time.
- [ ] Turn every bad session into a replay test (Stage 3) and an eval task (Stage 6).
- [ ] If the pass rate drops or an invariant is violated, drop back one level.

---

## Progress tracker

- [ ] Stage 0: Freeze and baseline
- [ ] Stage 1: Map and define the trusted core
- [ ] Stage 2: Core safety audit
- [ ] Stage 3: Scripted fake model
- [ ] Stage 4: Fault injection
- [ ] Stage 5: Invariants enforced in code
- [ ] Stage 6: Eval harness
- [ ] Stage 7: Context stress tests
- [ ] Stage 8: Observability
- [ ] Stage 9: TUI / interface audit
- [ ] All dogfooding gates met
- [ ] Stage 10: Staged dogfooding

---

## Open items (add yours here)

Your last message ended at "and also", so this section is a placeholder for whatever was meant to follow.

- [ ] _Add item_
- [ ] _Add item_

**Questions that would let the prompts be tailored further:**

- Which language and TUI framework is the agent written in? (Framework-specific traps exist: Ink re-render behavior, Bubble Tea message ordering, Textual reactive updates.)
- Which of these already exist: edit tool, shell tool, permission prompts, checkpointing?
- How does the module system load optional modules, and can they register tools?
