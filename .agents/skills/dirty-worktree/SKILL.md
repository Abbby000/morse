---
name: dirty-worktree
description: Work safely in a repository with unrelated uncommitted changes. Use before editing, staging, committing, or rebasing in a dirty worktree.
---

# Dirty worktree

Treat existing uncommitted changes as user work unless the user asks you to change them.

## Before editing

- Run `git status --short` and read the paths related to your task.
- Confirm the files you plan to edit belong to your task.
- If unrelated changes overlap with your task, explain the conflict before editing.

## While working

- Do not revert, reset, stash, or overwrite unrelated changes.
- Keep edits scoped to the task. Avoid formatting or cleanup outside touched files unless requested.
- If you discover an unrelated problem, report it separately. Do not bundle it into the same commit.

## Before committing

- Run `git status --short` again.
- Stage only files that belong to the intended commit.
- Split unrelated work into separate commits. Use the [commit-messages](../commit-messages/SKILL.md) skill for each commit message.
- Leave the repo in a working state after each commit.
