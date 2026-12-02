# Agent skills

This folder contains repo-local skills for agents working in this repository.

## Skills

| Skill                                                                | Use when                                                         | Governs                                                                                |
| -------------------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| [commit-messages](skills/commit-messages/SKILL.md)                   | Staging, committing, amending, or drafting commit text.          | Commit subjects, bodies, and splitting large changes into verifiable commits.          |
| [dirty-worktree](skills/dirty-worktree/SKILL.md)                     | Working in a repo with unrelated uncommitted changes.            | Checking status, avoiding unrelated edits, staging only intended files.                |
| [pr-descriptions](skills/pr-descriptions/SKILL.md)                   | Opening or updating a pull request description.                  | Problem, impact, changes, verification, and risk reporting.                            |
| [verification](skills/verification/SKILL.md)                         | Choosing checks before declaring work done.                      | Focused tests, type checks, boundaries/modules, docs checks, and connect verification. |
| [tui-modular-fix-contract](skills/tui-modular-fix-contract/SKILL.md) | A delegate owns one assigned TUI defect in an isolated worktree. | Small-scope TUI fix workflow and reporting contract.                                   |
| [agent-harness-engineering](skills/agent-harness-engineering/SKILL.md) | Any change to the loop, tools, permissions, context, providers, or TUI. | Project model, invariants, coding/testing standards, and definition of done.       |
