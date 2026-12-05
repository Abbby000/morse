# Phase H6: independent stack re-verification

Date 2026-12-03. Working directory `C:\Users\martian_\Documents\morse_code`. I followed `.agents/documentation/STACK-GROUNDING.md` Section 4 (`:52-87`) myself. I did not edit `.agents/stack.facts.md`, `.agents/stack.manifest.json` or `scripts/verify-stack.ts`. I did not install, upgrade or remove a dependency.

## Step 1: files read

`package.json` root and workspaces via the manifests discovered by walking the tree, `bun.lock`, no `bunfig.toml` (absent), `tsconfig.json`, `tsconfig.scripts.json`, `lefthook.yml`, `.github/workflows/ci.yml`, `.jscpd.json`, `modules.json`, `architecture.json`, `decisions.tsv`, `README.md`, `.gitignore`, `.gitattributes`, `apps/cli/src/main.ts` entry point checks, and the engineering skill at `.agents/skills/agent-harness-engineering/SKILL.md`. The design documents were re-read in full by an independent read-only analyst and by me for H7.

The folder used throughout is `.agents/` (plural). `.agent/` does not exist. This matches `.agents/work/doc-issues.md:7-8` (D-01/D-02 resolved).

## Step 2: commands actually run, with output

- `bun --version` -> `1.4.4`.
- `bun pm ls` -> `64 installed`; lists `@morse/*` seven workspaces and `typescript@7.0.2`.
- `bunx tsc --version` -> `Version 7.0.2`, exit 0.
- `bunx tsc --showConfig -p tsconfig.json` -> `strict: true`, `module: "esnext"`, `moduleResolution: "bundler"`, `jsx: "react-jsx"`, `target: "esnext"`, `noUncheckedIndexedAccess: true`, `verbatimModuleSyntax: true`, `allowImportingTsExtensions: true`, `resolveJsonModule: true`, `types: ["bun"]`, plus `isolatedModules: true`.
- `bun run scripts/verify-stack.ts` -> exit 1 with 3 errors: `typescript is not installed for . (expected 7.0.2)`, `ink is not installed for apps\cli (expected 8.0.0)`, `react is not installed for apps\cli (expected 19.3.1)`.
- `bun run check` -> `TS2688 Cannot find type definition file for 'bun'`, stopped before type checking 320 files, exit 1.
- `bun test` -> 502 pass, 36 fail, 35 errors, 538 tests in 115 files, exit 1.
- `bun run boundaries` -> `boundaries ok`, exit 0.
- `bun run dup` -> `bun: command not found: jscpd`, exit 1.
- `bun run docs:check` -> 3 stale generated files (`scripts/boundary-rules.generated.ts`, `docs/generated-status.md`, `docs/generated-modules.md`), exit 1.
- `Get-FileHash scripts/verify-stack.ts` and `.agents/documentation/verify-stack.ts` -> both `FA3CD87B0D5CEFEB3475472C50E463E32CFFC39...`. Byte-identical, but the hash differs from the value recorded in F-030.
- `bun .agents/work/probes/stricter-import-scan.ts` -> four lines: `scripts\verify-stack-lib.test.ts -> react`, `-> ink`, `-> @scope/pkg`, `-> ink`, exit 0. All four come from fixture template literals at `scripts/verify-stack-lib.test.ts:12,13,43,56`, not real imports. The shipped checker masks strings, so it did not flag them.
- `bun .agents/work/probes/typescript-7-api.ts` -> `Cannot find package 'typescript'`, exit 1. The probe cannot run in this workspace.
- `bun .agents/work/probes/intake-resolve.ts` (created by me) -> `typescript`, `ink`, `react`, `@types/bun` all `ResolveMessage: Cannot find package ...`, Bun 1.4.4.

Physical install evidence: `apps/cli/node_modules/ink` and `apps/cli/node_modules/react` are junctions into `node_modules/.bun/...`; their targets contain only `build/` and `cjs/` respectively, with no `package.json`. `node_modules/typescript` is a junction whose target has `bin`, `dist`, `lib`, `vendor` but no `package.json` at the junction root. `dist/` exists but is empty; `dist/morse.exe` is absent.

## Step 3: answers to the twelve questions

1. Bun is `1.4.4` (VERIFIABLE). Not pinned by `packageManager`, `engines`, `.bun-version`, `.node-version` or `.nvmrc`. CI pins `bun-version: 1.4.4` at `.github/workflows/ci.yml:14`. README documents 1.4 or newer.
2. Declared and lockfile-resolved versions are TypeScript 7.0.2, Ink 8.0.0, React 19.3.1. `bunx tsc --version` confirms TypeScript 7.0.2. Ink/React `package.json` files cannot be read in this workspace because the junction targets are incomplete, so the exact installed patch versions are UNVERIFIABLE here. Ink's peer range was recorded earlier as accepting React >=19.3.0; I cannot re-verify it now.
3. Test runner is `bun test`, from `package.json:14`; test files import from `bun:test`. VERIFIED by running it.
4. No linter exists. Formatter is `bun fmt --no-script` (`package.json:13`). Duplication check is `jscpd` (`package.json:23`), but the binary cannot start in this workspace. `bun fmt --help` was not needed; the command is quoted from `package.json`.
5. Typecheck is `bun run check` = `bun check && bun run check:scripts` (`package.json:11-12`). It currently fails on the incomplete `@types/bun` install, before typechecking.
6. ESM (`package.json:4`), resolved flags from `tsc --showConfig` as listed above, no path aliases. VERIFIED.
7. Workspaces are `apps/*`, `packages/*`, `packages/adapters/*` (`package.json:5-9`). Apps: `@morse/cli`, `@morse/server`. Libraries: `@morse/core`, `@morse/ui`, `@morse/connect`, `@morse/adapters-codex`, `@morse/adapters-local`. VERIFIED from manifests and `bun pm ls`.
8. Dev TUI is `bun run dev` = `bun run apps/cli/src/main.ts --watch`; production is `bun run build` -> `bun build --compile apps/cli/src/main.ts --outfile dist/morse.exe`. VERIFIED from `package.json:20,22`; no artifact is present now.
9. Hooks and CI: `lefthook.yml:3-23` runs check, stack:verify, test, format, size, boundaries, dup, docs:check in parallel. `.github/workflows/ci.yml:10-21` runs install --frozen-lockfile, stack:verify, check, test, boundaries, dup, docs:check. VERIFIED.
10. Node built-ins in source: `node:assert/strict`, `node:child_process`, `node:crypto`, `node:fs`, `node:fs/promises`, `node:module`, `node:os`, `node:path`, `node:process`, `node:readline/promises`, `node:stream`. Bun APIs: `Bun.file`, `Bun.semver`, `Bun.serve`, `Bun.sleep`, `Bun.spawnSync`, `Bun.version`. VERIFIED by source scan.
11. Build step exists at `package.json:22`; `dist/` is gitignored (`.gitignore:2`) and empty in this workspace.
12. Dependencies not mentioned in the design docs include `zod`, `drizzle-orm`, `jscpd`, `lefthook`, `@types/bun`, `string-width`, `react-devtools-core`, `@types/react`, plus the declared TypeScript/Ink/React versions. VERIFIED from manifests against the document inventory.

## Step 4: comparison with the existing facts ledger and manifest

| Ledger row          | Earlier claim                                                            | My result                                                                                                    | Label                                                                       |
| ------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| F-001, F-002, F-006 | TS 7.0.2 and Bun 1.4.4 installed                                         | Confirmed by `bunx tsc --version` and `bun --version`                                                        | VERIFIED                                                                    |
| F-003, F-004, F-005 | Ink 8.0.0, React 19.3.1, peer range compatible                           | Junction targets lack `package.json`; cannot re-read versions or peers                                       | UNVERIFIABLE now                                                            |
| F-007               | Bun not pinned in package metadata, pinned in CI                         | Confirmed                                                                                                    | VERIFIED                                                                    |
| F-008               | `bun test` with `bun:test`                                               | Confirmed by running                                                                                         | VERIFIED                                                                    |
| F-009               | No linter; `bun fmt`, `jscpd`                                            | Confirmed as declarations; `jscpd` cannot start                                                              | VERIFIED with runtime caveat                                                |
| F-010               | `check` is the typecheck command                                         | Confirmed at `package.json:11-12`                                                                            | VERIFIED                                                                    |
| F-011               | `tsconfig.scripts.json` covers `scripts/`                                | Confirmed at `tsconfig.scripts.json:7`                                                                       | VERIFIED                                                                    |
| F-012               | Resolved tsconfig flags                                                  | Confirmed by `tsc --showConfig`, plus `isolatedModules: true` not listed in the row                          | VERIFIED, INCOMPLETE                                                        |
| F-013, F-014        | ESM, no aliases, types `["bun"]`                                         | Confirmed                                                                                                    | VERIFIED                                                                    |
| F-015, F-016, F-017 | Workspaces and isolated installs                                         | Confirmed; junctions show isolation                                                                          | VERIFIED                                                                    |
| F-018               | Dev/prod TUI commands                                                    | Confirmed from scripts                                                                                       | VERIFIED                                                                    |
| F-019, F-020        | lefthook 2.2.2 and its gate list                                         | Confirmed at `lefthook.yml:3-23`                                                                             | VERIFIED                                                                    |
| F-021               | CI has no stack verifier step                                            | Now false. `ci.yml:16` runs `bun run stack:verify`. The row was written before `e49ab37` and was not updated | STALE / CONTRADICTED for current state                                      |
| F-022, F-023        | Node built-ins and Bun APIs                                              | Confirmed by scan                                                                                            | VERIFIED                                                                    |
| F-024               | `dist/morse.exe` present, 117,905,408 bytes                              | `dist/` is empty, binary absent                                                                              | CONTRADICTED now                                                            |
| F-025, F-026, F-027 | Install command, text lockfile, no bunfig                                | Confirmed                                                                                                    | VERIFIED                                                                    |
| F-028, F-029        | Extra dependencies, workspace resolution                                 | Confirmed                                                                                                    | VERIFIED                                                                    |
| F-030               | Checker copied byte-for-byte, SHA-256 `078415A7...`                      | Byte-for-byte match confirmed; actual SHA-256 begins `FA3CD87B...`                                           | PARTIALLY VERIFIED, hash value CONTRADICTED                                 |
| F-031               | stack:verify wired into scripts, hooks and CI                            | Confirmed at `package.json:15`, `lefthook.yml:8-9`, `ci.yml:14,16`                                           | VERIFIED                                                                    |
| F-032               | Repo dirty, base branch `master`                                         | Now clean; branch renamed `main`; `refactor/stack-grounding` checked out                                     | STALE, historically accurate                                                |
| F-033               | verify-stack exits 1 with 8 errors (tsconfig + 7 import false positives) | Exits 1 with 3 package-install errors; no tsconfig or import error reported                                  | CONTRADICTED for current state                                              |
| F-034               | `bun check` passes 299 files, `check:scripts` has 5 TS2339               | `bun run check` stops at TS2688 before typechecking 320 files                                                | CONTRADICTED for current state                                              |
| F-035               | Stricter probe finds no undeclared bare imports                          | Probe now prints 4 fixture-literal matches and no conclusion line                                            | CONTRADICTED as stated; the four are false positives from template literals |
| F-036               | `tsc --showConfig` resolves manifest flags                               | Confirmed                                                                                                    | VERIFIED                                                                    |
| F-037               | TS 7 JS module exposes only version APIs                                 | Probe cannot run because `typescript` cannot be resolved                                                     | UNVERIFIABLE now                                                            |

Manifest comparison: every assertion still matches what the repository declares. `schema: 1`, Bun `>=1.4.4`, the three package rows, `peerChecks`, the tsconfig `mustEqual` flags, all ten `requiredScripts`, and the import roots all agree with the files. I did not weaken any assertion. The failing check is caused by an incomplete `node_modules`, not by a manifest mismatch.

## Corrections proposed, not applied

1. Add a dated correction row to `.agents/stack.facts.md` for F-021, F-024, F-032, F-033, F-034 and F-035, keeping the original rows as historical claims.
2. Add UNVERIFIABLE notes for F-003, F-004, F-005 and F-037 until the install is repaired.
3. Correct the recorded hash in F-030 to the value produced now, keeping the old value with a date.
4. Add `isolatedModules: true` to F-012.
5. Do not change `.agents/stack.manifest.json` or `scripts/verify-stack.ts`.

## Blocker requiring your decision

Repairing the install requires `bun install --frozen-lockfile` or an equivalent dependency operation, which P7 forbids without a decision record and your approval. I did not run it. Recommended default: approve a separate hygiene slice that records the repair in `decisions.tsv`, re-runs the full gate, and then applies the dated corrections above. Until then, `verify-stack`, `check`, `dup` and most of `bun test` cannot pass, and no later slice can meet the "green before commit" rule.
