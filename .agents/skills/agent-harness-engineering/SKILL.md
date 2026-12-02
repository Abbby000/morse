---
name: agent-harness-engineering
description: Read this before changing anything in this repo. Explains what this project is (a modular, terminal-based coding agent), the reliability-first philosophy behind it, the invariants that must never break, the coding and testing standards to follow, what "done" means, and how to propose follow-up features. Use it for any task touching the agent loop, tools, permissions, context handling, providers, evals, or the TUI.
---

# Agent Harness Engineering

## 1. What this project is

This repo is a **terminal coding agent**: a model-driven loop that reads, edits and runs code on a user's machine, with a TUI/CLI interface. It is modular and roughly 47k lines.

The goal is **not** to ship the most features. The goal is an agent that a developer can **trust with real code**. Every change you make should move the project toward that, or at minimum not move it away.

The owner is not yet dogfooding this agent on real work, because trust has to be earned first. That means reliability work outranks new features right now.

> Fill in before use:
> - Language / framework: `[e.g. TypeScript + Ink]`
> - Entry point: `[e.g. src/cli.tsx]`
> - Run tests: `[e.g. npm test]`
> - Lint / typecheck: `[e.g. npm run lint && npm run typecheck]`
> - Run the eval smoke set: `[e.g. npm run evals -- --smoke]`

## 2. The core mental model

Two layers, treated differently:

| Layer | Examples | How we gain confidence |
|---|---|---|
| **Deterministic harness** | Edit tool, path confinement, permissions, checkpoints/rollback, shell execution, loop limits, context handling | Exhaustive tests, fault injection, fuzz/property tests. Aim for "boring and near-certain". |
| **Probabilistic model behavior** | Planning, tool choice, code quality of generated edits | Measured with evals (pass rates over repeated runs). Never assumed. |

**Rule of thumb:** if a safety property matters, enforce it in code. Never rely on a system-prompt instruction as the only protection. Prompts are suggestions; code is a guarantee.

## 3. Architecture principles

- **Core vs optional.** Core modules (agent loop, edit tool, shell tool, permissions, checkpointing, context management, provider layer) must be small, well tested, and free of surprises. Optional modules (UI, extra tools, integrations, plugins) must not be able to bypass core checks.
- **Every tool goes through the same gates.** A plugin or new tool uses the same path confinement, permission check, checkpointing and logging as built-in tools. Do not add side doors.
- **Clear module boundaries.** Do not reach into another module's internals. Depend on its public interface. Avoid circular dependencies. If a boundary is awkward, fix the boundary instead of working around it.
- **Providers are swappable.** Keep model-specific code inside the provider layer. The loop talks to an interface, so a scripted fake provider can replace the real one in tests.
- **Prefer simple over clever.** Small functions, explicit data flow, boring control flow. Cleverness in the core is a liability.
- **Fail loudly and early.** An unexpected state should produce a clear error, not a silent fallback or a guess.

## 4. Invariants: never break these

If a change would violate one of these, stop and flag it instead of proceeding.

1. **No write outside the workspace root.** All paths are resolved (symlinks, `..`, absolute paths, case tricks) and confined.
2. **No edit without a prior read** of that file in the current session.
3. **No edit if the file changed since it was read** (stale-file detection).
4. **Edits are exact or anchored.** Zero matches or multiple matches is an error, never a guess.
5. **Every write is checkpointed before it happens**, and one command can undo it.
6. **Writes are atomic** (temp file plus rename) and preserve permissions, line endings and encoding.
7. **Every turn is bounded**: max turns, max tokens/cost, and repeated-failure detection (same failing action 3 times means stop and ask).
8. **Shell commands have timeouts, output caps, and kill the whole process group.** Destructive patterns (`rm -rf`, force-push, `reset --hard`, `curl | sh`) are blocked or need approval.
9. **Secrets never reach the model or the logs.**
10. **Cancellation actually stops in-flight work.**
11. **The terminal is always restored on exit**, including on crash or signal.
12. **"Done" is verified, not claimed.** Success claims must be backed by real command output (tests, lint, typecheck).
13. **Tests are never deleted or weakened to make a task pass.**

## 5. How to approach any task

1. **Read first.** Read the relevant modules, their tests and `ARCHITECTURE.md` (if present) before editing. Summarize your understanding in one or two sentences before changing code.
2. **Find the smallest correct change.** Prefer a focused diff over a rewrite. Do not refactor unrelated code in the same change.
3. **Write or update tests first when feasible**, especially for anything in the core. For a bug, write a failing test that reproduces it, then fix it.
4. **Make the change.** Follow the code standards below.
5. **Verify.** Run the tests, linter and typecheck. Read the actual output. If something fails, say so honestly and fix it. Do not paper over it.
6. **Report.** Summarize what changed, why, what you verified, and what you did not verify.

If the task is ambiguous, or conflicts with an invariant, **ask or flag it** instead of guessing.

## 6. Code standards

- Match the existing style, naming and structure of the surrounding module.
- Type everything the language allows. No `any`/untyped escape hatches in the core without a comment explaining why.
- Validate inputs at module boundaries (tool arguments, model output, file contents, config). Treat model output as **untrusted input**.
- Errors: return or throw errors with actionable messages. Include what failed, why, and what the caller (or model) can do next. No swallowed exceptions. No raw stack traces shown to users.
- Side effects at the edges. Keep pure logic separate from I/O so it can be unit tested.
- Keep functions small and single-purpose. Name things for what they do.
- Comments explain **why**, not what. Document non-obvious decisions and any invariant a function relies on.
- No dead code, no commented-out code, no stray debug logging.
- Do not add a dependency without a clear reason. Prefer the standard library. If you add one, justify it in the change summary.
- Concurrency: be explicit about ordering. Streaming output, user input and state updates must not race.

## 7. Testing standards

Use the right tool for each layer:

- **Unit tests** for pure logic.
- **Scripted fake provider tests** for the agent loop (normal turns, multi-tool turns, tool errors, max-turn cutoff, cancellation). No network, no API key, deterministic.
- **Fault-injection tests**: malformed tool-call JSON, API 429/500, stream dying mid-call, hanging or flooding shell commands, `kill -9` mid-write, disk full, permission denied, file changed under the agent, crash and resume.
- **Property/fuzz tests** for the path resolver and the edit tool.
- **Eval tasks** (see `evals/`) for end-to-end behavior, measured as pass rate over several runs.
- **Replay tests**: any real session that went wrong should become a permanent regression test.

A bug fix without a regression test is incomplete.

## 8. Interface (TUI) standards

The interface should feel like a mature terminal agent. Do not assume how other tools behave from memory; use this list as the reference.

- Streaming text appends smoothly. No flicker, no full-screen redraw per token, no ghost lines.
- Markdown renders correctly, including partial markdown mid-stream. Code blocks are highlighted.
- Layout survives terminal resize. Unicode width (emoji, CJK) is handled.
- Colors degrade gracefully (`NO_COLOR`, 16-color, light/dark backgrounds). Non-TTY mode works.
- Input: multiline, readline-style editing, persistent history, safe large-paste handling, slash commands with autocomplete, file mentions, queued input while streaming.
- Esc interrupts the current turn. Ctrl+C interrupts first, and exits on a second press.
- Tool calls show name and key arguments on one line, with clear status (pending, running, success, failed). Long output is truncated with a way to expand. Edits show a readable colored diff.
- Risky actions show a clear approval prompt (allow once / always / deny) with a preview, and the prompt cannot be buried by streaming output.
- A status area shows activity with elapsed time, model, branch/directory, context usage and cost.
- Errors are actionable and offer a retry path.

## 9. Definition of done

A change is done only when **all** are true:

- [ ] It solves the stated task and nothing unrelated.
- [ ] No invariant in section 4 is weakened.
- [ ] Tests added or updated, including a regression test for bug fixes.
- [ ] Tests, lint and typecheck pass, and you looked at the real output.
- [ ] No new circular dependencies or boundary violations.
- [ ] Error messages and any user-facing output are clear.
- [ ] Docs updated if behavior, architecture or commands changed.
- [ ] The change summary lists what changed, how it was verified, and what was not verified.

## 10. Current priorities (in order)

Work is staged. Do not skip ahead to features while earlier stages are open.

1. Freeze features; map the architecture and define the trusted core.
2. Core safety audit; fix P0 and P1 findings.
3. Scripted fake model with record and replay.
4. Fault-injection suite.
5. Invariants enforced in code, with tests that try to violate them.
6. Eval harness with a smoke set and a full set.
7. Context stress tests (compaction must not lose the task, plan or file state).
8. Observability: structured logs, replayable sessions, end-of-session change summary.
9. TUI audit and fixes.
10. Staged dogfooding: read-only, then propose-only, then approved edits on a branch, then auto-approved edits, then self-hosting.

If the task you were given belongs to a later stage than the current priority, mention that in your summary.

## 11. Suggesting follow-up features

You are encouraged to notice opportunities. After finishing a task, add a short **"Suggested follow-ups"** section to your summary. Do not implement suggestions unless asked.

**Good suggestions are:**
- Grounded in something you saw while working (a bug, a missing guard, a rough edge, a repeated pattern).
- Small enough to describe in a few sentences.
- Tied to the project's goals: reliability, trust, visibility, safety, interface quality.

**Format each suggestion like this:**

```
- **Title**: one line
  - Why: what problem or risk it addresses, with evidence (file:line, repro, or eval result)
  - Sketch: the smallest reasonable approach
  - Effort / risk: S / M / L, and what could go wrong
  - Stage: which priority stage in section 10 it belongs to
```

**Prioritize suggestions in this order:**
1. Anything that could destroy work or silently produce wrong code (safety and correctness).
2. Gaps in tests, evals or observability that hide failures.
3. Interface behavior users expect from mature agents but that is missing here.
4. Quality-of-life and polish.
5. New capabilities.

Ideas worth watching for: missing invariant tests, tools that skip a gate, outputs that are not capped, error messages the model cannot act on, sessions that cannot be replayed, eval tasks that should exist, slash commands or status indicators that users would expect.

Optionally append accepted-looking ideas to `.agents/backlog.md` (one entry per idea, same format) so they are not lost. Do not reorder or delete existing entries.

## 12. What to avoid

- Large rewrites or sweeping renames mixed into unrelated changes.
- Adding features while core stages are open.
- Silent fallbacks, swallowed errors, or "best guess" behavior in tools.
- Claiming success without running verification.
- Weakening, skipping or deleting tests to get green.
- Putting safety logic only in prompts.
- Adding dependencies casually.
- Inventing facts about how other tools or libraries behave. If you are unsure, say so and check the docs or the code.

## 13. When in doubt

Stop and ask. A short clarifying question is cheaper than a wrong edit in the core. When reporting, be specific, cite file and line, separate what you **verified** from what you **suspect**, and say plainly what you did not check.
