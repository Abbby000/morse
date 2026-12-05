---
name: commit-messages
description: Rules for writing git commit messages in this repo and pushing them. Use when staging, committing, pushing, amending, or drafting commit text.
---

# Commit messages

Write commit messages in simple, understandable English. Say what changed in plain words a new contributor would get on the first read. Do not use slice codes, requirement tags or other internal shorthand in the subject or body (no `A-04:`, no `[REQ-001]`) — describe the change itself. The same plain-English rule applies to push and pull request messages.

## Simple form

Copy this shape. One subject line, one blank line, then a short body. Stop there.

```text
Subject in plain words that names the change

Why this shape, in one or two short sentences.
Any constraint a reviewer must know, in one short sentence.
```

- The subject reads well alone in `git log --oneline`.
- The body says why, not what the diff already shows.
- Two to four body sentences is enough for most commits. Use one paragraph per idea.
- No file lists, no counts, no slice codes, no test tallies unless a gap matters.

Before you commit, check the message against this list:

- Could a new contributor say what changed after one read of the subject?
- Does the body explain the reason without repeating the diff?
- Would the message still make sense in six months with no other context?
- Is there any tag, count, or file list? Remove it.

## Subject

- Use an imperative verb: `Add`, `Fix`, `Remove`, `Refactor`, `Move`, `Rename`, `Stream`.
- Name the affected area or behavior: `Stream OpenCode prompt turns through event SSE`.
- Say what changed, not how much work it felt like.
- Keep the subject specific and short enough to scan in `git log --oneline`.

## Body

- Add a body when the reason, constraint, or tradeoff is not obvious from the subject.
- Explain what changed for users or maintainers, and why the change took this shape.
- Mention verification only when it matters to the change, such as a manual check or a known gap.

## Commit and push together

- When you commit in this repo, push in the same turn to `origin main`. Finished work never stays only on local `main`.
- Fetch first. If `main` is behind, rebase onto `origin/main`, resolve conflicts, then push.
- Push only after the pre-commit gates pass. If a gate fails, fix it, or leave the work uncommitted and say why.
- Never force-push `main`.
- Skip the push only when the user explicitly asked for commit only, or asked not to push.

## Split large changes

- Split a large change set into small commits that are easy to verify and review.
- Make each commit stand on its own. It should pass the relevant checks and leave the repo in a working state.
- Group files by purpose. Keep files that must change together in the same commit so the split does not create broken or unreasonable intermediate states.
- Leave changes that do not belong with the current commit in the worktree. Do not stage them just to empty the worktree.
- Give those changes their own commit when they can stand alone.
- Combine leftover changes in one commit only when they form one verifiable unit and cannot be isolated without breaking checks or losing shared context.
- Write a modular subject for each commit. Each message should describe that commit's scope, not the entire work queue.

## Do not

- Do not write vague subjects: `Update files`, `Misc fixes`, `Stuff`, `WIP cleanup`.
- Do not prefix subjects with internal codes or tags (`A-04:`, `[REQ-001]`); write the plain-English change instead.
- Do not dump counts or brag: `Add 50 feature blah bah blha stuff`.
- Do not list every file. The diff already does that.
- Do not hide unrelated changes behind one generic message. Split the commit or describe the actual shared purpose.
- Do not fold incompatible work into the current commit to clean the worktree.
- Do not claim tests or verification you did not run.

## Examples

Bad:

- `Add 50 feature blah bah blha stuff`
- `Update code`
- `Fix bugs and misc stuff`

Bad, cluttered:

```text
A-04 [REQ-001] huge refactor stuff (50 files, 300 tests pass)
Changed file_a.ts, file_b.ts, file_c.ts and lots more.
Also fixed some bugs and cleaned up everything.
```

Good:

- `Add Codex and OpenCode models to composer catalog`
- `Stream OpenCode prompt turns through event SSE`
- `Keep Codex selection when connect key is chosen`
- `Bound shell commands with a timeout and kill the whole tree`
- `Restructure the repo layout and add the world model projection`

Good with body:

```text
Stream OpenCode prompt turns through event SSE

Use /api/session/{id}/prompt with /api/event for tool-less turns so text
and reasoning deltas reach the TUI as they arrive. Keep /generate for
tool turns because the prompt path does not expose parseable morse tool
calls.
```
