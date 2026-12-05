# Follow-ups

New ideas go here, not into code. Ranked by safety first.

1. Repair the incomplete `node_modules` under a decision record. Until this lands, no slice can leave the tree green. Slice H-01.
2. Decide what to do with the 51 harness-injected skill directories under `.agents/skills/`. They are untracked and unignored. I recommend keeping them and adding `.agents/skills/` to the ratification ledger rather than deleting anything.
3. Add code owners for the core packages. Strength bar S9 and R24 require it. No `.github/CODEOWNERS` exists.
4. Evaluate the official specifications for JSON-RPC 2.0, JSON Schema, semantic versioning, MCP and LSP capability negotiation before adopting any of them. ADR slice B-05. All five are currently UNVERIFIED here.
5. Replace the placeholder performance budgets with measured values from the B-08 harness. Do not tighten a budget to make a check pass.
6. Reconcile the 24 document conflicts in `doc-issues.md`. D-11, D-12, D-13, D-16 and D-19 need your decision before the affected slices begin.
7. Repair the broken `node_modules/@morse/cli` junction pointing at a nonexistent `packages/cli`. It breaks recursive scans. No deletion proposed.
8. Update stale `decisions.tsv` pointers from `packages/cli` and `packages/server` to `apps/cli` and `apps/server`. Slice H-15.
9. Add the linter question to a decision record. No linter exists, and the design documents assume one. Do not add a dependency without approval.
10. Consider a `CODEOWNERS` and protected-main rule together with the hook gate; this is a governance change and needs approval.
