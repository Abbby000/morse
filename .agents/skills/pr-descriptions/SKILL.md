---
name: pr-descriptions
description: Write clear, reviewable pull request descriptions. Use when opening a PR, updating a PR body, or summarizing a branch for review.
---

# PR descriptions

Write a PR description that lets a reviewer understand the change before reading the diff.

## Include

- **Problem.** State the bug, gap, or task that caused the change.
- **Impact.** Say what changes for a user or maintainer.
- **Changes.** Summarize the key behavior or structure changes. Group related changes.
- **Verification.** List commands run, manual checks, and checks not run.
- **Risks.** Call out rollout risk, compatibility concerns, or follow-up work.

## Do not

- Do not paste raw logs, long command output, or SHA lists. Link artifacts when needed.
- Do not write vague summaries like `misc fixes` or `updates`.
- Do not claim verification you did not run.
- Do not hide unrelated changes. Split the work or explain the shared purpose.
