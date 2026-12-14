# Framework focus and codebase process plan

Status: planning only. This document changes no behavior and approves no build.

It answers two questions.

1. What should we focus on in the agent framework?
2. How do we make the codebase follow the nine process rules?

## 1. Where the codebase stands

Facts below come from the tree at commit `70309f4`.

| Rule                         | State           | Evidence                                                                                                            |
| ---------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------- |
| One folder per feature       | Partial         | `packages/core/src` is one folder per concept. `apps/cli/src` and `packages/ui/src` are mostly flat files.          |
| Strict imports ban           | Strong, gaps    | `architecture.json` plus `bun run boundaries` cover packages and tests. No rule covers relative reach out of a folder. |
| No comment in code           | Gate + baseline | The comment gate holds 1686 legacy lines in 161 files. The count can only shrink.                                  |
| Better API designs           | Partial         | `bun run api` pins the public surface. The SDK README lists three open gaps.                                        |
| Directory as context         | Gate + baseline | The README gate holds 25 open folders out of 52. The count can only shrink.                                         |
| Package-oriented monorepo    | Done            | Nine packages and two apps share one lockfile and one gate set.                                                     |
| API-based architecture       | Mostly done     | Protocol, client, server, and SDK exist. The server has no checkpoint route.                                         |
| Infrastructure as code       | Missing         | No Dockerfile, compose file, or deploy config. Two CI workflows exist.                                              |
| Clean database schema        | Partial         | `packages/connect/src/store/schema.ts` has indexes. It has no foreign keys, no version table, and a duplicated SQL string. |

`packages/core/src/agent/async/README.md` states the async runtime has no loop integration.
The thin subagent design in `docs/canonical/architecture/01-execution-core/09-thin-subagents.md` is proposed, not built.
`packages/core/src/agent/subagent-spec.ts` holds the preset library and the grant and budget rules, with tests.

## 2. Focus areas, in priority order

**P0. Make subagents real.** The repo advertises fan-out. The spec types exist. The spawn path does not.
This is the highest-value framework work, and it matches the nine rules: one folder per feature, API first, and imports held by the gate.

**P1. Close the two missing foundations.** Clean database schema and infrastructure as code.
Both are cheap now and expensive later. Both add no new agent surface.

**P2. Fix agent context.** One folder per feature plus a README per folder.
An agent reads the tree before it reads a prompt. A flat folder wastes that budget.

**P3. Tighten the rules that already work.** Comment ban, import hardening, and API polish.
Each is one small gate plus a burn-down.

## 3. Work plan

Each task is one subagent unit of work.
Each task changes one folder and carries its own test.
Owner names use the presets in `subagent-spec.ts`: scout, builder, reviewer, runner.

### Area A. Subagent spawn path (P0)

Goal: a parent agent spawns a child session from a spec and gets a handle back.
Done test: a scripted parent spawns two children, both report, and the parent ledger holds their usage.

| ID  | Task                                                                                       | Owner    | Write scope                                    |
| --- | ------------------------------------------------------------------------------------------ | -------- | ---------------------------------------------- |
| A1  | Add the `spawn_subagent` tool schema. Validate with `validateSubagentSpec`.                | builder  | `packages/core/src/tools`                      |
| A2  | Refuse a spec outside the ceiling, the parent grant, or the declared fan-out cap.           | builder  | `packages/core/src/tools`, test file           |
| A3  | Create the child session through the session link registry. Return a handle id.            | builder  | `packages/core/src/protocols`                  |
| A4  | Stream child progress to the parent as events with provenance.                            | builder  | `packages/core/src/agent/async`                |
| A5  | Roll child usage into the parent ledger. Keep child claims unverified.                    | builder  | `packages/core/src/verify`                     |
| A6  | Propagate cancel and steer at runner safe points. Prove no orphan write.                   | reviewer | `packages/core/src/agent/async`                |

### Area B. Async tool dispatch in the loop (P0)

Goal: a tool call can run as a handle instead of blocking the turn.
Done test: a scripted provider calls a slow tool, the loop returns a handle, and the result lands on a later turn.

| ID  | Task                                                                        | Owner    | Write scope                     |
| --- | --------------------------------------------------------------------------- | -------- | ------------------------------- |
| B1  | Add a `tool_round` shape for a pending handle, with a typed result slot.    | builder  | `packages/core/src/agent/types.ts` |
| B2  | Dispatch a tool through the scheduler when the tool declares async support. | builder  | `packages/core/src/agent`       |
| B3  | Replay a finished handle into history once, and only once.                  | builder  | `packages/core/src/agent`       |
| B4  | Cancel on abort, and kill the tool tree. Add a fault-injection test.        | reviewer | `packages/core/src/agent/async` |
| B5  | Record handles in the event journal, and prove replay reproduces the run.   | runner   | `packages/core/src/events`      |

### Area C. Clean database schema (P1)

Goal: one schema source, versioned migrations, and real constraints.
Done test: a test opens a fresh database, migrates it twice, and gets the same tables and indexes.

| ID  | Task                                                                             | Owner   | Write scope                        |
| --- | -------------------------------------------------------------------------------- | ------- | ---------------------------------- |
| C1  | Replace the hand-written SQL string with migrations generated from the schema.   | builder | `packages/connect/src/store`       |
| C2  | Add a `schema_migrations` table and one row per applied step.                    | builder | `packages/connect/src/store`       |
| C3  | Add foreign keys for decision edges, action links, and session references.       | builder | `packages/connect/src/store`       |
| C4  | Add CHECK constraints for the enum columns, and match drizzle defaults to SQL.    | builder | `packages/connect/src/store`       |
| C5  | Split the session history blob into one table per item kind.                     | builder | `packages/connect/src/store`       |
| C6  | Add an upgrade test: an old file migrates and keeps its rows.                    | reviewer | `packages/connect/src/store`       |

### Area D. Infrastructure as code (P1)

Goal: the server starts from one declared environment.
Done test: a clean machine builds the image, starts it, and the health route answers.

| ID  | Task                                                                 | Owner   | Write scope        |
| --- | -------------------------------------------------------------------- | ------- | ------------------ |
| D1  | Add a Dockerfile for `apps/server`. Pin Bun. Run as a non-root user.  | builder | repo root, `apps/server` |
| D2  | Add a compose file with one server service and one volume for sessions. | builder | repo root       |
| D3  | Write the env contract as data: name, required, default, secret.     | builder | `apps/server`      |
| D4  | Fail startup on a missing required env var, and name the variable.   | builder | `apps/server`      |
| D5  | Add one CI job that builds the image and calls the health route.     | runner  | `.github/workflows` |

### Area E. One folder per feature (P2)

Goal: every feature folder holds its code, its tests, and its README.
Done test: `bun run modules` lists every feature folder, and no folder holds more than 12 files.

| ID  | Task                                                                   | Owner   | Write scope            |
| --- | ---------------------------------------------------------------------- | ------- | ---------------------- |
| E1  | Move the CLI flag files into `apps/cli/src/args`.                      | builder | `apps/cli/src`         |
| E2  | Move the classic renderer files into one folder per renderer area.     | builder | `apps/cli/src/classic` |
| E3  | Move `packages/ui/src` theme files into `src/theme`.                   | builder | `packages/ui/src`      |
| E4  | Move protocol and ontology top-level files into feature folders.       | builder | both `src` folders     |
| E5  | Add a README per `src` folder. Name owner, files, and rules.           | scout   | the 25 open folders     |
| E6  | Add a gate: every `src` folder has a README.                          | builder | repo checks            |

Do one move per change. Move the test with the file. Update `modules.json`, then run `bun run docs:generate`.

### Area F. Strict imports ban (P2)

Goal: an import that leaves its feature folder goes through the package index.
Done test: a fixture that reaches across folders fails the boundary gate.

| ID  | Task                                                                          | Owner   | Write scope              |
| --- | ----------------------------------------------------------------------------- | ------- | ------------------------ |
| F1  | Ban a relative import that resolves outside its feature folder.               | builder | `architecture.json`, `packages/core/src` |
| F2  | Replace `"external": "all"` in core with the real list.                      | builder | `architecture.json`      |
| F3  | Ban `export *` in a package index.                                            | builder | `packages/*/src/index.ts` |
| F4  | Add the fixture set: one file per denied import shape.                        | reviewer | checks folder            |
| F5  | Make core import `@morse/ontology` only through its index.                    | builder | `packages/core/src`      |

### Area G. No comments in code (P3)

Goal: zero comment lines in production source. Tests keep only a generator marker if a tool writes it.
Done test: the new gate reports zero in `src`, and fails on one added comment.

| ID  | Task                                                                     | Owner    | Write scope                 |
| --- | ------------------------------------------------------------------------ | -------- | --------------------------- |
| G1  | Add a gate that counts comment lines in non-test source.                 | builder  | repo checks                 |
| G2  | Record the current count as a baseline that can only shrink.             | builder  | baseline file               |
| G3  | Move each `why` comment into the folder README or a type name.           | scout    | the ten files with most comments |
| G4  | Keep `-- because` lint reasons and `typed-ok` markers. Exempt them.      | builder  | gate                        |
| G5  | Reach zero, then make the gate fail on any new comment.                  | reviewer | `packages/*/src`, `apps/*/src` |

G3 must keep one exception. The lint gate requires a reason after `eslint-disable-next-line`. Keep that form.

### Area H. Better API designs (P3)

Goal: one small interface per package, and a thin host.
Done test: the API snapshot covers every package index, and the SDK gaps are closed or recorded as decisions.

| ID  | Task                                                                  | Owner    | Write scope            |
| --- | --------------------------------------------------------------------- | -------- | ---------------------- |
| H1  | Serve checkpoint routes from the kernel HTTP starter.                 | builder  | `apps/server`          |
| H2  | Make `serverHost` and the `ws` transport share one endpoint.          | builder  | `packages/sdk`, `packages/client` |
| H3  | Give `embedHost` a stop handle so a caller owns host lifetime.        | builder  | `packages/sdk`         |
| H4  | Add one conformance case per transport to the client suite.           | reviewer | `packages/client`      |
| H5  | Cut each package index to its smallest surface, then refresh the snapshot. | builder | `packages/*/src/index.ts` |

## 4. Rules for subagent work

- One task, one branch, one folder. Two subagents never write the same folder.
- A builder writes code and its failing test. A reviewer writes no product code.
- A scout reads and writes only a README or a report.
- A runner runs checks and reports the exit code. It writes no source.
- Each task ends with `bun test <folder>` and `bun run static`.
- A task that needs a shared manifest change is its own task.
- No task raises a baseline count.

## 5. Order of work

1. Wave 0: G1 to G4 and E6. Done. The comment gate and the README gate run on today's tree, with a baseline each. A new comment or a new folder without a README fails the gate.
2. Wave 1: A1 to A3 and B1 to B2. The subagent core path lands.
3. Wave 2: A4 to A6 and B3 to B5. Fan-out is safe and observable.
4. Wave 3: C1 to C6 and D1 to D3. Schema and infrastructure.
5. Wave 4: E1 to E5 and F1 to F5. Layout and imports.
6. Wave 5: the rest. Comments, API polish, and CI coverage.

Wave 1 and wave 2 hold the framework focus. Do not start wave 3 work while a wave 1 task is open.

## 6. Open choices

- Area A needs one decision first: does a child run in the parent process, or in a socket host?
- Area C needs one decision first: SQLite only, or a second backend that forces a real seam?
- Area D needs one target first: a single container host, or a compose file for local use only?

## 7. What this plan does not do

It builds nothing.
It gives no task to a live subagent. This chat can start only a web-research agent, so the coding tasks must run in a coding session or in the repo's own harness.
It does not reopen a decision in `docs/canonical/decisions.tsv`.
