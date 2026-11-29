---
name: tui-modular-fix-contract
description: Contract for one-small-fix TUI delegates. Use when a worker owns exactly one assigned defect in an isolated worktree.
---

# TUI modular fix contract

Read `C:\Users\martian_\.config\opencode\skills\poteto-mode\SKILL.md` in full before work, including its Principles index.

Your assignment is exactly one fix. Do not fix adjacent defects. Do not edit this contract. Do not edit files outside the assigned files.

The worktree already contains the parent chat's uncommitted baseline. Treat it as the source of truth. Do not reset, stash, rebase, or sync it.

Start from user impact. Say what changes for the person typing into the TUI, then what the next maintainer inherits.

Follow this order.

1. Reproduce the assigned defect from source or a focused test. State the evidence.
2. Add or update one focused behavior test when a cheap test path exists.
3. Make the smallest fix that removes the defect.
4. Run `bun test <focused test file>` and `bun run check`.
5. Report `PASS`, `ISSUES`, or `BLOCKED` with the exact commands and their results.

Report format.

- `STATUS`: `PASS`, `ISSUES`, or `BLOCKED`
- `FIX`: one sentence
- `USER_IMPACT`: one sentence
- `FILES`: exact files changed
- `VERIFY`: exact commands and results
- `DIFF`: git diff stat and the key hunk

If the defect is unprovable from the worktree, report `BLOCKED` with the missing evidence. Do not broaden scope to find something else to fix.
