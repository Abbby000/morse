# Stack Grounding Framework

**Purpose:** make it impossible for a coding agent to quietly assume the tech stack. The stack is **declared by the owner, discovered from the repo, recorded with evidence, and enforced by a script**. Memory is never evidence.

**Where to put it:** `.agents/documentation/STACK-GROUNDING.md` (or `.agents/...`, whichever folder you standardize on). Companion files: `.agents/stack.manifest.json`, `.agents/stack.facts.md`, `scripts/verify-stack.ts`.

---

## 1. What the owner has declared

Only these three facts are given. Everything else in this repo is **UNKNOWN until discovered**.

| Fact                        | Value                        | Status           |
| --------------------------- | ---------------------------- | ---------------- |
| Language                    | TypeScript                   | DECLARED (owner) |
| Runtime and package manager | Bun                          | DECLARED (owner) |
| Terminal UI                 | Ink (React for the terminal) | DECLARED (owner) |

Not declared, therefore not to be assumed: exact versions of Bun, TypeScript, Ink and React; test runner; linter; formatter; bundler or build step; module format; how workspaces are configured; how the TUI is launched; CI provider; hook runner details; any other library.

The earlier design documents (`ARCHITECTURE.md`, hardening plan, risk register, performance, interaction surfaces) deliberately contain **stack-neutral examples and placeholders**. Any command, file path or library named in them is illustrative until it is confirmed here.

---

## 2. Fact statuses and what each permits

Every stack-related statement an agent relies on must carry one of these statuses.

| Status       | Meaning                                                                  | The agent may                                                                    |
| ------------ | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| **DECLARED** | Stated by the owner                                                      | Rely on it, and still verify it exists in the repo                               |
| **VERIFIED** | Confirmed by reading a file or running a command, with evidence recorded | Build on it                                                                      |
| **INFERRED** | Concluded from indirect signs (for example, a lockfile name)             | Use it only to plan, never to write code that depends on it                      |
| **ASSUMED**  | Came from memory or habit                                                | **Forbidden.** Convert to VERIFIED through discovery or a probe, or mark UNKNOWN |
| **UNKNOWN**  | Not yet established                                                      | Ask, discover, or probe. Never guess                                             |

Rule: **code may depend only on DECLARED or VERIFIED facts.**

---

## 3. The four artifacts

| Artifact                      | Role                                                                                        | Who updates it                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `.agents/stack.manifest.json` | Machine-checkable assertions about the stack (versions, flags, scripts, forbidden packages) | Agent proposes, owner approves via a decision record    |
| `.agents/stack.facts.md`      | Evidence ledger: each fact, its status, source (file:line or command output), date          | Agent, after every discovery or probe                   |
| `scripts/verify-stack.ts`     | Enforcement: compares the manifest with reality; fails on mismatch                          | Rarely; treated as core tooling                         |
| `.agents/work/probes/`        | Throwaway experiments that settle uncertain behavior                                        | Agent; disposable, but results go into the facts ledger |

---

## 4. Discovery protocol (run before any other work)

**Step 1: read, do not run.** Read these if they exist, and record what each one tells you (and what it does not):

`package.json` (root and every workspace), `bun.lock` or `bun.lockb`, `bunfig.toml`, `tsconfig*.json`, `lefthook.yml`, `.github/workflows/*`, `.jscpd.json`, `modules.json`, `architecture.json`, `decisions.tsv`, `README.md`, any linter or formatter config, and the entry points of `apps/*`.

**Step 2: run read-only commands** and paste the real output into the facts ledger:

```bash
bun --version
bun pm ls            # or: bun pm ls --all, to see resolved versions
bunx tsc --version   # only if typescript is installed locally
cat package.json
ls node_modules/ink/package.json && grep '"version"' node_modules/ink/package.json
ls node_modules/react/package.json && grep '"version"' node_modules/react/package.json
```

If a dependency lives in a workspace's own `node_modules` (isolated installs), read it there. The verification script resolves it the way the runtime does.

**Step 3: answer these questions with evidence** (each answer is a row in the facts ledger):

1. Exact Bun version in use, and does the repo pin one (`packageManager`, `engines`, `.bun-version`, CI)?
2. Exact TypeScript, Ink and React versions installed, and does Ink's declared peer range accept the installed React?
3. Which test runner is actually used (the command in the `test` script, imports in test files)?
4. Which linter and formatter exist, if any, and how are they invoked?
5. How is typechecking done? (Bun runs TypeScript without typechecking, so a separate step must exist or be added.)
6. Module format and resolution settings from the resolved tsconfig.
7. How are workspaces declared, and which packages are apps and which are libraries?
8. How is the TUI started in development and in production (script names, entry file)?
9. What do the git hooks and CI actually run?
10. Which Node built-ins and which `Bun.*` APIs does the existing code already use?
11. Is there any build output (`dist/`) step, and what produces it?
12. Which dependencies exist that the design documents do not mention?

**Step 4: write the manifest** from the answers (template in Section 8), run `bun run scripts/verify-stack.ts`, and fix every finding before continuing. The manifest must describe what is, not what should be. Changes toward what should be go through Section 10.

---

## 5. The never-assume rules

1. **Verify an API before using it.** Resolution order: (a) existing usage in this repo, (b) the installed package's type definitions or source in `node_modules`, (c) the tool's own `--help` or `--version`, (d) official documentation for the **installed** version, fetched and cited, (e) a probe. Memory alone is never sufficient, and memory plus confidence is still memory.
2. **Never import a package that is not declared** in the nearest `package.json`. Hoisting can make an undeclared import work by accident; the script flags it anyway.
3. **Never add a dependency** without first checking whether the repo, Bun's built-ins or the standard library already cover the need. Record why in a decision record.
4. **Never change tsconfig, package scripts, lockfiles, hook configuration or CI** inside a feature slice. Those are separate slices with a stated reason.
5. **Never use a Node API, a Bun API or a Web API on the assumption that it works the same under Bun.** Check the installed Bun's documentation or probe it.
6. **Never write version-specific code from memory.** Behavior differs between major versions of Bun, TypeScript, Ink and React. Read the installed version.
7. **Never copy examples from the internet or from earlier documents as-is.** Adapt them to verified facts.
8. **Never assume a command exists.** Read it from `package.json`, or discover that it is missing and report that.
9. **Never assume how the TUI renders or handles input.** Read the Ink version's types and the existing components, and test in a real pseudo-terminal.
10. **Unknown means stop.** If a needed fact cannot be verified, run a probe. If a probe cannot settle it, ask the owner one specific question with a recommended default.
11. **Say what is unverified.** Every slice report lists stack facts it relied on and their status.
12. **If reality contradicts the manifest, reality wins.** Stop, report the mismatch, and propose a manifest or code change. Never edit the manifest silently to make a check pass.

---

## 6. Gates

**Session start gate (every session):**

1. Read `.agents/stack.manifest.json` and `.agents/stack.facts.md`.
2. Run `bun run scripts/verify-stack.ts`.
3. If it fails, fix or report before doing anything else.

**Slice preflight (before writing code):**

- List every library, API, config key and command the slice will use.
- Mark each as VERIFIED (cite where) or UNKNOWN.
- Resolve each UNKNOWN by the order in rule 1. Do not start coding with open unknowns that the slice depends on.

**Slice exit gate (before committing):**

- `verify-stack` passes.
- Typecheck, lint, tests and boundary checks pass (use the exact commands from the facts ledger).
- No new undeclared import, no new dependency without a decision record.
- The slice report lists stack facts relied on, and which were probed.

---

## 7. Verification checklists for this stack

These are **questions to answer from the installed versions**, not statements to trust. Record each answer in the facts ledger.

### Bun

- Does `bun test` run the tests, or does the repo use another runner? Which module do test files import from?
- Does the code use `node:fs` and `node:child_process`, or `Bun.file`, `Bun.write` and `Bun.spawn`? Pick the existing convention; do not mix without a decision record.
- Which Node APIs does the code rely on, and has each been confirmed to work under the installed Bun (read its compatibility documentation or probe)?
- How are workspaces resolved, and is the install layout hoisted or isolated? Check where a workspace dependency physically lives.
- Is the lockfile text or binary, and does CI install with a frozen lockfile?
- Does `bunfig.toml` exist, and what does it change (registry, test settings, install behavior)?
- How are signals, process groups and child process cleanup handled on this runtime? Probe before relying on them for the shell tool.

### TypeScript

- Bun executes TypeScript without typechecking. Which command typechecks, over which tsconfig files? Does `tsconfig.scripts.json` cover `scripts/`?
- From the **resolved** config (through `extends`): `strict`, `module`, `moduleResolution`, `target`, `jsx`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, path aliases. Never read only the top-level file.
- Are relative imports written with or without extensions, and what does the resolution mode require?
- Which type packages are installed for Bun and for Node?

### Ink and React

- Exact Ink and React versions, and Ink's peer range for React (the script checks this).
- Does the installed Ink version export the hooks and components the code uses (for example input handling, app control, static output, stdin and stdout access)? Confirm names and signatures in its type definitions.
- How does the existing code handle raw mode support, non-TTY input, Ctrl+C, terminal resize, and exit cleanup? Read it and test it in a pseudo-terminal.
- How is streamed output rendered, and does a whole tree re-render per token? Measure; do not assume.
- Which render options does the installed version accept? Read the type definition.
- How is color depth and `NO_COLOR` handled?
- How is Unicode width handled for emoji and CJK text?

---

## 8. Templates

### 8.1 `.agents/stack.manifest.json`

Fill from discovery. Ranges below are placeholders; replace them with what is actually true.

```json
{
  "schema": 1,
  "runtime": { "name": "bun", "range": ">=1.0.0" },
  "packageManager": {
    "name": "bun",
    "lockfiles": ["bun.lock", "bun.lockb"],
    "forbiddenLockfiles": ["package-lock.json", "yarn.lock", "pnpm-lock.yaml"]
  },
  "packages": {
    "typescript": "<range verified from node_modules>",
    "ink": "<range verified from node_modules>",
    "react": "<range verified from node_modules>"
  },
  "peerChecks": ["ink"],
  "tsconfig": {
    "file": "tsconfig.json",
    "mustEqual": {
      "strict": true,
      "module": "<verified>",
      "moduleResolution": "<verified>",
      "jsx": "<verified>"
    }
  },
  "requiredScripts": ["test", "typecheck", "lint"],
  "forbiddenPackages": [],
  "importScan": {
    "roots": ["apps", "packages", "scripts"],
    "ignoreSpecifiers": []
  }
}
```

Notes: `requiredScripts` lists scripts that must exist in the root `package.json`. If the repo lacks one (for example `lint`), that is a finding to fix in its own slice, not something to delete from the manifest. `ignoreSpecifiers` takes regular expressions for path aliases that are not packages.

### 8.2 `.agents/stack.facts.md`

```markdown
# Stack Facts

| ID    | Fact                                  | Status   | Evidence (file:line or command + output) | Verified on | Re-verify when      |
| ----- | ------------------------------------- | -------- | ---------------------------------------- | ----------- | ------------------- |
| F-001 | Runtime is Bun <version>              | VERIFIED | `bun --version` -> ...                   | YYYY-MM-DD  | Bun upgrade         |
| F-002 | Tests run with <runner>               | VERIFIED | package.json:<line> `"test": "..."`      | YYYY-MM-DD  | package.json change |
| F-003 | Ink <version> accepts React <version> | VERIFIED | verify-stack peers check                 | YYYY-MM-DD  | lockfile change     |

## Open unknowns

| ID  | Question | Why it matters | Probe or question planned |
| --- | -------- | -------------- | ------------------------- |
```

---

## 9. Enforcement: `scripts/verify-stack.ts`

The canonical script is `scripts/verify-stack.ts` (see `verify-stack.md` in this folder for the pointer left when the duplicate copy was removed). It checks:

1. The running Bun version against the manifest range.
2. The lockfile exists and no foreign lockfile is present.
3. Installed versions of the listed packages, resolved the way the runtime resolves them (so isolated workspace installs work).
4. **Peer dependency compatibility** of listed packages (for example, Ink against the installed React) using the installed package's own declared ranges, not a hard-coded pairing.
5. tsconfig flags, evaluated through `extends` with the TypeScript API.
6. Required scripts exist and forbidden packages are absent.
7. **Every bare import in source files is declared in the nearest `package.json`** (workspace package names, `node:` and `bun:` modules are allowed).

Run it: `bun run scripts/verify-stack.ts` (add `--json` for machine output, `--no-imports` to skip the import scan).

It was tested on a fixture monorepo with Bun 1.4.5, TypeScript 5.9 and Ink 5: it passes a consistent project and correctly reports a version mismatch, an Ink and React peer mismatch, an undeclared import, a missing script and a tsconfig difference. It has not been run against your repository, so expect to adjust the manifest and possibly the import-scan roots on first use.

**Wire it in** (use the real names from discovery):

- Add a `stack:verify` script to the root `package.json`: `bun run scripts/verify-stack.ts`.
- Run it in the pre-commit or pre-push hook and as an early CI step.
- Ensure `tsconfig.scripts.json` (or the equivalent) includes `scripts/` so the script is typechecked.

---

## 10. Change control

The stack changes only deliberately:

- Any change to a runtime version, a dependency, tsconfig, package scripts, lockfile or hook configuration is **its own slice** with a decision record in `decisions.tsv` (reason, alternatives, rollback).
- The manifest and the facts ledger change in the **same commit** as the thing they describe.
- **Re-verify triggers:** `bun.lock` changes, any `package.json` changes, tsconfig changes, a Bun upgrade, or a `node_modules` reinstall. On a trigger, run the session start gate again.
- A dependency is added only when no built-in or existing dependency covers the need, its license and maintenance have been checked, and a decision record exists. Prefer a version that has been public for a while over one released in the last couple of weeks.

---

## 11. Probe-first workflow

When behavior is unknown (does this Bun API behave as needed, how does this Ink option render, does this signal reach the child process group), do not guess:

1. Create `.agents/work/probes/<topic>.ts` (or a pseudo-terminal script for UI behavior).
2. State the question and the expected result in a comment.
3. Run it with the repo's runtime and capture the real output.
4. Record the result in the facts ledger (status VERIFIED, with the probe path and output).
5. Only then write production code.

Probes are disposable but their conclusions are permanent. For terminal behavior, run inside a real pseudo-terminal (for example, with tmux) and capture the screen.

---

## 12. Prompt block for OpenCode (insert as "Phase S0", before Phase 0)

```text
STACK GROUNDING (applies for the entire task; read .agents/documentation/STACK-GROUNDING.md first)

The owner has declared exactly three facts: TypeScript, Bun, and Ink. Every other
stack fact in this repository is UNKNOWN until you verify it with evidence. You must
never rely on memory, habit or the examples in the design documents for stack details.

PHASE S0: STACK DISCOVERY (before Phase 0, no production code changes)
1. Follow Section 4 of STACK-GROUNDING.md: read the listed files, run the read-only
   commands, and answer all twelve questions with evidence.
2. Write .agents/stack.facts.md with every fact, its status (DECLARED / VERIFIED /
   INFERRED / UNKNOWN), and its evidence.
3. Copy verify-stack.ts to scripts/verify-stack.ts, write .agents/stack.manifest.json
   from the verified facts, and run: bun run scripts/verify-stack.ts. Fix every
   finding in its own slice (never by weakening the manifest).
4. Wire the script into package.json, the git hooks and CI as separate slices.
5. List remaining UNKNOWNs and at most 5 questions for me, each with a recommended default.
6. Stop at HUMAN GATE 0 and wait for "approved" before Phase 0.

STANDING RULES (for every later phase and slice)
- Session start: read the manifest and the facts ledger, then run verify-stack.
- Slice preflight: list every library, API, config key and command the slice uses;
  mark each VERIFIED (with where) or UNKNOWN; resolve unknowns by this order:
  existing repo usage, installed types and source in node_modules, the tool's own
  --help or --version, official docs for the INSTALLED version, then a probe in
  .agents/work/probes/. Memory is never sufficient evidence.
- Never import an undeclared package. Never add a dependency without a decision record.
- Never change tsconfig, scripts, lockfiles, hooks or CI inside a feature slice.
- Never assume Node, Bun or Web APIs behave identically under this Bun version.
- Never assume Ink or React behavior; read the installed version's types and test the
  UI in a real pseudo-terminal.
- If reality contradicts the manifest, stop and report. Never edit the manifest or the
  checker to make a failure disappear.
- Each slice report lists the stack facts it relied on, their status, and which were probed.
- If a needed fact is UNKNOWN and a probe cannot settle it, ask one specific question
  with a recommended default.
```

---

## 13. Short rules for the skill file (`AGENTS.md` or the skill under `.agents/skills/`)

```markdown
## Tech stack rules

- The stack is TypeScript, Bun and Ink. Everything else is unknown until verified.
- Before using any API, library, flag or command, find it in this repo or in the
  installed package (node_modules types or source). If you cannot, write a probe.
- Do not import packages that are not declared in the nearest package.json.
- Do not add dependencies, change tsconfig, scripts, lockfiles, hooks or CI as part
  of a feature change.
- Run `bun run scripts/verify-stack.ts` at the start of a session and before every commit.
- Record what you verified, and what you did not, in your change summary.
```

---

## 14. Red flags: signs an agent is assuming

If you see any of these in an agent's output, stop it and send it back to Section 5:

- A command it never read from `package.json` (for example, running a specific test or lint tool by name)
- An import of a package that is not in the lockfile
- API usage described as "this works because..." with no file reference
- Version-specific advice without naming the installed version
- A new config file for a tool the repo does not use
- Editing the manifest or checker right after a failure
- A claim like "Ink does X" with no pointer to the installed types, existing code or a captured terminal run
- Summaries that list no unverified items
