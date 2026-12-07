---
name: verification
description: Pick the smallest proof for a code or docs change in this repo. Use before declaring work done, when choosing checks, or when reporting verification.
---

# Verification

Run the smallest check that proves the changed behavior. Report every command you ran and every relevant command you did not run.

## Choose checks by change

- **Any change.** Run `bun run static` (types, lint, hygiene, boundaries, modules, cycles, dead code, secrets, integrity, licenses, docs, format, audit) plus the focused tests below. Static gates ratchet against baseline files; counts only shrink, so fix violations instead of raising baselines.
- **Behavior or bug fix.** Run the focused test file or test name first. Run broader package tests when the change crosses module boundaries.
- **Types or public interfaces.** Run `bunx tsc --noEmit`. Use `bun run check` when script types or the full check path matters.
- **Package boundaries or module layout.** Run `bun run boundaries` or `bun run modules`.
- **Generated docs or docs scripts.** Run `bun run docs:check`.
- **Connect, model catalog, or provider flow.** Run focused tests, then `bun run verify-connect` or `bun run verify-opencode` when credentials or local services are available.
- **Formatting or lint-only changes.** Run the narrowest formatter or check that covers the touched files.

## Report results

- Name the command and whether it passed, failed, or was skipped.
- If a check was skipped, say why: missing credentials, unavailable local service, unrelated pre-existing failure, or cost.
- Do not claim a check passed unless you ran it in this session.
