# Agent skills

This folder contains repo-local skills for agents working in this repository.

## Skills

| Skill                                                                  | Use when                                                                | Governs                                                                                |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| [commit-messages](skills/commit-messages/SKILL.md)                     | Staging, committing, amending, or drafting commit text.                 | Commit subjects, bodies, and splitting large changes into verifiable commits.          |
| [dirty-worktree](skills/dirty-worktree/SKILL.md)                       | Working in a repo with unrelated uncommitted changes.                   | Checking status, avoiding unrelated edits, staging only intended files.                |
| [pr-descriptions](skills/pr-descriptions/SKILL.md)                     | Opening or updating a pull request description.                         | Problem, impact, changes, verification, and risk reporting.                            |
| [verification](skills/verification/SKILL.md)                           | Choosing checks before declaring work done.                             | Focused tests, type checks, boundaries/modules, docs checks, and connect verification. |
| [tui-modular-fix-contract](skills/tui-modular-fix-contract/SKILL.md)   | A delegate owns one assigned TUI defect in an isolated worktree.        | Small-scope TUI fix workflow and reporting contract.                                   |
| [agent-harness-engineering](skills/agent-harness-engineering/SKILL.md) | Any change to the loop, tools, permissions, context, providers, or TUI. | Project model, invariants, coding/testing standards, and definition of done.           |
| [morse-repo-map](skills/morse-repo-map/SKILL.md)                       | First task in this repo, or a task that crosses packages.               | Folder ownership, gates, generated files, and work order.                              |
| [morse-core-agent](skills/morse-core-agent/SKILL.md)                   | Loop, tools, compaction, approvals, checkpoints, hot reload.            | Stop reasons, history rules, dispatch, events, and limits.                             |
| [morse-core-framework](skills/morse-core-framework/SKILL.md)           | Ports, protocols, policy, kernel, ontology, capabilities, verify.       | Framework contracts and trust rules.                                                   |
| [morse-cli](skills/morse-cli/SKILL.md)                                 | Flags, classic session, TUI state, input, slash commands, doctor.       | Entry modes, deps composition, layout traps, and approval UI.                          |
| [morse-server](skills/morse-server/SKILL.md)                           | HTTP routes, sessions, SSE streams, auth, checkpoint endpoints.         | Config, cwd boundary, stream rules, and disk sessions.                                 |
| [morse-connect](skills/morse-connect/SKILL.md)                         | Remote providers, store, credentials, catalog, decision tools.          | RemoteDeps wiring, migrations, and secret rules.                                       |
| [morse-ui](skills/morse-ui/SKILL.md)                                   | Themes, glyphs, markdown parser, bars, tool presentation.               | Token rules, width rules, and streaming match checks.                                  |
| [morse-adapters](skills/morse-adapters/SKILL.md)                       | Codex auth and wire format, local fs, shell runner, session store.      | Refresh rules, shell rules, abort kill, and atomic writes.                             |
