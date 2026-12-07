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

## Planned surfaces and backends S3 to S8 (F-01)

Planned only. Nothing below is approved to build. Full plan lives in `docs/surface-backend-plan.md`. D-12 blocks every tranche until Wave 1 injection work and Wave 2 authentication and isolation work have both passed.

### S3. Local server and web client with observer mode

- Status. Planned only, not approved to build. REQ-054.
- Gate first. D-12, meaning Wave 1 and Wave 2 both passed, plus B-12 thin client exit and the B-14 written remote authentication plan recorded.
- Conformance suite. Session Protocol fake-surface conformance with a web profile, including resume, reconnect, and observer-cannot-approve cases. Golden transcripts must pass.

### S4. Container sandbox backend and Execution Protocol worker

- Status. Planned only, not approved to build. REQ-055.
- Gate first. D-12, meaning Wave 1 and Wave 2 both passed, in planned order after S3.
- Conformance suite. Backend conformance suite on the container backend, plus escape-attempt suite. Session Protocol fake-surface conformance and golden transcripts must stay green.

### S5. Desktop wrapper

- Status. Planned only, not approved to build. REQ-056.
- Gate first. D-12 inherited through S3, plus the S3 exit recorded green first.
- Conformance suite. Session Protocol fake-surface conformance with a desktop profile, including keychain, notification, and version parity cases. Golden transcripts must pass.

### S6. Cloud control plane

- Status. Planned only, not approved to build. REQ-057.
- Gate first. D-12 in full, meaning Wave 1 and Wave 2 both passed, plus the S4 backend conformance exit recorded green first.
- Conformance suite. Backend conformance suite for the cloud backend, plus tenant separation, quota enforcement, and strict policy ceiling tests. Session Protocol fake-surface conformance and golden transcripts must pass.

### S7. Mobile client and editor integration

- Status. Planned only, not approved to build. REQ-058.
- Gate first. D-12, meaning Wave 1 and Wave 2 both passed, plus a reachable kernel from S3 or S6.
- Conformance suite. Session Protocol fake-surface conformance for mobile and editor profiles, including async approval and editor-edit-through-policy-gate cases. Golden transcripts must pass.

### S8. VM backends and long-lived environments

- Status. Planned only, not approved to build. REQ-059.
- Gate first. D-12, meaning Wave 1 and Wave 2 both passed, plus the S4 backend conformance pattern proven on containers first.
- Conformance suite. Backend conformance suite on the VM backend, including snapshot, restore, and configuration drift cases. Session Protocol fake-surface conformance and golden transcripts must stay green.
