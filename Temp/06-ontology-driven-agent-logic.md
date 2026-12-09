# Ontology-driven agent logic - implementation spec

Status: design spec only. No code was changed for this document.
Source: code and tests read on 2026-12-09. Line references drift. File paths are stable.
Companion: `03-memory-ontology-findings.md` owns the gap audit for memory and ontology.

## Purpose

Morse memory records what the agent saw and did. This spec makes that memory drive agent logic.
One mechanism connects the two. World model facts feed one policy gate. Denials return to the model as fixable tool results.
Planning and completion read the same fact set. The model then satisfies missing facts instead of bypassing rules.

An end user gets stricter behaviour. The agent cannot edit a stale file or claim success without fresh evidence.
A maintainer gets one rule location. Rules live in ontology packs as typed data.
Tools keep physics checks. Tools record facts. Tools do not own policy.

## What exists today

| Piece                         | State                            | Evidence                                                                                                                                              |
| ----------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| World model store             | Done and wired in CLI and server | `packages/ontology/src/world-model.ts`; `apps/cli/src/agents.ts:83`; `apps/server/src/sessions.ts:160`                                                |
| Read receipt recording        | Done                             | `tools/read.ts` calls `recordRead`; `world-model.ts` holds `receiptFor` and `isReceiptStale`                                                          |
| Fresh receipt gate for edit   | Done inside the tool             | `tools/edit.ts` checks the receipt and observes the new hash itself                                                                                   |
| World projection to the model | Done                             | `ontology/projection.ts`; agent asks for a capped allowance in `agent/agent.ts`                                                                       |
| Typed constraint engine       | Done in isolation                | `ontology/constraints.ts`; kinds are `requires` and `deny-unless-annotated`; chaining caps at 8 rounds                                                |
| Constraint gate wrapper       | Done in isolation                | `constraintPep` in `constraints.ts`; used only by tests today                                                                                         |
| Shipped packs                 | Data only                        | `packs/core.ts` and `packs/code-workspace.ts` use prose strings; prose constraints are advisory and never deny                                        |
| Policy gate in dispatch       | Optional and absent in hosts     | `Deps.pep` in `agent/types.ts`; absent means no gate; `runToolIn` dispatches only when `ctx.pep` is set                                               |
| Capability ids for packs      | Mismatched                       | Pack capability strings are sentences. Dispatch uses the tool name. The capability registry uses a separate `tool.<name>` id in `capabilities/ids.ts` |
| Claim and evidence ledger     | Done, partial loop wiring        | `verify/verify.ts`; the loop builds the ledger; no host passes acceptance criteria yet                                                                |
| Denial reason at dispatch     | Dropped                          | `dispatch` in `policy/index.ts` returns a request or null. `runToolIn` returns a generic denial error                                                 |

Two mismatches block the design today.

1. Pack capability strings do not equal dispatch capability values.
2. The fact set ignores the world model. `actionTokens` in `constraints.ts` reads action params only.

## Target flow

1. A tool finishes. The tool or the loop writes entities, relations, claims, and evidence with provenance.
2. The model proposes the next tool call.
3. A pure fact function reads the world model and the proposed action.
4. The fact function emits fact tokens.
5. The constraint engine evaluates typed pack rules over those facts.
6. A denial returns the missing fact in the tool result error.
7. The model satisfies the missing fact and retries. The retry passes the gate.
8. The same fact set marks plan steps eligible and claims open or supported.

## Step 1. Record logic state as entities

Files and receipts are not enough. Logic needs these entity types.

| Entity        | Key props                | Relations                     | Written by                              |
| ------------- | ------------------------ | ----------------------------- | --------------------------------------- |
| `Goal`        | id, text                 | has criterion claims          | Host or user turn                       |
| `PlanStep`    | id, order, state         | requires facts or entities    | Loop from user plan or host plan        |
| `File`        | path, hash               | guarded by checkpoint         | `read`, `edit`, `write` tools           |
| `ReadReceipt` | file id, hash            | proves a read of one file     | `read` tool through `recordRead`        |
| `Checkpoint`  | file id, snapshot ref    | guards a file mutation        | Loop checkpoint code                    |
| `CommandRun`  | command, exit code       | supplies evidence for a claim | `bash` tool result handling in the loop |
| `Claim`       | subject, criterion ref   | supported by evidence         | Loop from acceptance criteria           |
| `Evidence`    | subject, exit code, time | supports or refutes a claim   | Loop from tool results                  |

Current limits to respect.

- `Entity.props` is `Record<string, unknown>` in `ontology/types.ts`. Builders must validate props at write time.
- Add typed builder helpers next to `ids.ts`. One builder per entity type. Builders set id, type, props, and provenance together.
- Model-generated plans carry trust `model-generated`. That trust cannot act as instructions. User criteria carry `user` trust. Keep that split.
- Relations are append-only today. Step state changes need a new entity version or a state prop convention. Pick one convention in the builder module and test it.

## Step 2. Emit facts from memory

Add one pure module. It lives at `packages/ontology/src/facts.ts` in the `@morse/ontology` package.

Proposed signature:

```ts
export function factsForAction(
  world: WorldModel,
  action: ExecutionAction,
): ReadonlySet<string>;
```

Fact naming convention:

| Fact pattern                  | Emitted when                                                            |
| ----------------------------- | ----------------------------------------------------------------------- |
| `fresh-read-receipt:<path>`   | A receipt exists for the path and its hash matches the file entity hash |
| `stale-read-receipt:<path>`   | A receipt exists and `isReceiptStale` returns true                      |
| `file:<path>`                 | A file entity exists for the path                                       |
| `checkpoint:<path>`           | A checkpoint entity guards the path                                     |
| `claim-open:<claim id>`       | A claim has no supporting evidence after the last mutation              |
| `evidence-fresh:<subject>`    | Evidence exists after the last mutation of the subject                  |
| `satisfied:<constraint name>` | Derived by the existing chaining step in `constraints.ts`               |

Rules for the fact function:

- Read only typed entity fields. Never parse free-form props text.
- Derive action targets from known params. The `edit` tool targets one file. The `write` tool targets many files. Emit one fact per target file.
- Return a plain set. The function does no IO and reads no clock.
- Keep the function pure so tests need no filesystem.

## Step 3. Declare rules as typed data

Convert prose preconditions in `packs/code-workspace.ts` into typed constraints.

| Rule name                   | Capability        | Fact required                                                  | Policy                                     |
| --------------------------- | ----------------- | -------------------------------------------------------------- | ------------------------------------------ |
| `edit-needs-fresh-receipt`  | `edit`            | `fresh-read-receipt:<target path>`                             | deny                                       |
| `write-needs-fresh-receipt` | `write`           | `fresh-read-receipt:<target path>` when the file entity exists | deny                                       |
| `write-needs-checkpoint`    | `write`           | `checkpoint:<target path>`                                     | deny, only after checkpoint semantics land |
| `step-order`                | any mutating tool | `satisfied:<prior step rule>`                                  | deny                                       |
| `annotated-capability`      | every tool        | existing implicit deny-unless-annotated rule                   | deny                                       |

Two engine changes support this table.

1. Fact templates. Add template resolution for `requires` values with a `{path}` placeholder. Resolve the placeholder from action params. Keep static fact strings working for existing tests.
2. Extra facts. Add an `extraFacts` option to `evaluateConstraints`. The constraint wrapper fills it from `factsForAction`. Existing callers without the option keep current behaviour.

Capability id decision:

- Use the tool name as the pack capability. Dispatch already does this in `runToolIn`.
- Do not reuse the `tool.<name>` registry id for pack rules. The registry gates tool availability. Pack rules gate action preconditions. Two different jobs need two id spaces.
- Fix pack capability strings to list real tool names. The pack quality gate in `packs/gate.ts` can enforce this once exported.

Keep prose constraints as documentation. Typed constraints decide. Prose stays advisory by design in `constraints.ts`.

## Step 4. Surface the denial reason

The model cannot fix a missing fact it cannot see.

Changes:

1. Add an evaluation return path in `policy/index.ts`. Return the `PolicyEvaluation` beside the request. Keep `dispatch` as a thin wrapper for existing callers.
2. In `runToolIn`, put `decision.reason` in the denied tool result error.
3. Name the missing fact in the reason. The constraint engine already writes reasons of the form "requires X for capability Y".

Test expectation: an edit without a read returns an error that names the fresh receipt fact. The file on disk stays unchanged.

## Step 5. Wire the gate in hosts

The PEP input carries only the action and mode. The world model is not in that input. Two wiring shapes are possible.

Option A. Capture the world model in the wrapper closure. The host creates one world model instance. The host passes that same instance as `deps.worldModel` and into the constraint wrapper options. This is the smaller change. It needs a new wrapper option for the world model or a fact provider callback.

Option B. Extend `PolicyEvaluationInput` with the world model. This changes a protocol type. Every host and adapter sees the change for no clear gain.

Take Option A for the first implementation.

CLI wiring in `apps/cli/src/agents.ts`:

```ts
import { constraintPep, type PolicyEnforcementPoint } from "@morse/core";
import {
  CODE_WORKSPACE_PACK,
  factsForAction as worldFactsForAction,
} from "@morse/ontology";

const allowBase: PolicyEnforcementPoint = {
  evaluate: (input) => ({
    actionId: input.action.id,
    capability: input.action.capability,
    decision: { allow: true, mode: input.mode, reason: "base allows" },
  }),
};

const worldModel = options.worldModel ?? createWorldModel();
const pep = constraintPep(allowBase, [CODE_WORKSPACE_PACK], {
  factsForAction: (action, input) =>
    worldFactsForAction(worldModel, action, input.cwd),
});

// In the returned Deps object:
worldModel,
pep,
```

Only the code-workspace pack goes into the gate in this phase. Its typed rules decide. Its capabilities name all six tools, so the implicit annotation rule passes for built-ins. The core pack stays prose documentation for planning and verification semantics.

Hosts pass `requireAnnotation: false`. The capability registry already gates which host tools may run. Annotation would deny host-provided tools such as decision tools for lacking a pack entry. Explicit typed rules still deny. This trade-off was measured in the CLI wiring tests.

Notes on this snippet:

- The ontology now lives in `packages/ontology` as `@morse/ontology`. Packs and facts import from there. `constraintPep` lives in core policy and imports from `@morse/core`.
- The capability registry check in `runToolIn` still runs first. The base allow point does not replace it.
- Approval prompts inside tools still run after the gate. A gate denial now happens before any approval prompt. That ordering is correct for precondition failures. It avoids asking a user to approve an action that will fail anyway.
- Server wiring mirrors the CLI. The server builds deps in `apps/server/src/sessions.ts`. Apply the same shared instance rule there.
- Tests can use the scripted provider from `packages/core/src/providers`. No network is needed for gate tests.

## Step 6. Close the write-back loop

Every tool result must refresh the facts the gate reads next.

| Tool result               | Write-back                                                                                |
| ------------------------- | ----------------------------------------------------------------------------------------- |
| `read` success            | File entity and read receipt exist already through `recordRead`                           |
| `edit` success            | New file hash entity exists already through `observeFile`; record a mutation for the path |
| `write` success           | File entities for written paths; record a mutation per path                               |
| `bash` success or failure | CommandRun entity; evidence record for matching claims; never discard failed evidence     |
| Any mutation              | Mark prior evidence for that subject stale through `recordMutation`                       |

Loop work in `agent/agent.ts`:

- Record claim and evidence provenance when recording from tool results. The audit in `03-memory-ontology-findings.md` flags missing provenance as a gap.
- Record mutations through the ledger whenever `edit` or `write` succeeds. Staleness then follows from `resolveClaims` in `verify/verify.ts`.
- Keep tool-side hash physics in `edit.ts`. The tool must still refuse a torn write. The gate owns the policy decision. Defence in depth is acceptable here. Deleting the tool check is a later cleanup after parity tests pass.

## Step 7. Let facts drive planning and completion

Gate decisions are one consumer. Two more consumers reuse the same facts.

Planning:

- A plan step is eligible when its precondition facts hold.
- Project eligible steps and open claims with higher priority in `projection.ts`.
- Priority today favours goal path matches and instruction trust. Add open claim and eligible step priority beside those signals.
- Keep trust separation. User criteria render as instructions. Model-generated steps render as data.

Completion:

- A claim is supported only by evidence recorded after the last mutation of its subject. `resolveClaims` already encodes this.
- Hosts must pass acceptance criteria for completion gating to matter. That host wiring is gap 3 in `03-memory-ontology-findings.md`.
- Completion stays a ledger verdict. The model text never upgrades a claim by itself.

## Implementation sequence

Each step ends in a verifiable state. Run the focused tests named per step.

1. Fact module. Add `ontology/facts.ts` with `factsForAction`. Unit tests cover fresh receipt, stale receipt, missing receipt, multi-file write targets, and checkpoint presence. Run `bun test packages/ontology`.
2. Engine extension. Add fact template resolution and the `extraFacts` option in `constraints.ts` (now under `packages/core/src/policy/`). Existing constraint tests must pass unchanged. Add template tests. Run `bun test packages/core/src/policy/constraints.test.ts`.
3. Denial reasons. Return the decision from the policy layer and surface the reason in `runToolIn`. Add a tool test that asserts the missing fact name in the error. Run `bun test packages/core/src/tools packages/core/src/policy`.
4. Pack conversion. Add typed constraints to the code-workspace pack. Align capability strings to tool names. Keep prose entries as documentation. Run the pack tests and the pack gate if exported.
5. Host wiring. Wire `pep` in `apps/cli/src/agents.ts` and `apps/server/src/sessions.ts` with the shared world model rule. Add a scripted-provider end to end test. The test edits without a read and expects denial. It reads then edits and expects success. It changes a file hash out of band and expects denial again.
6. Write-back parity. Record mutations and evidence provenance in the loop. Add a test where a passing test run goes stale after a later edit. Run `bun test packages/core/src/agent packages/core/src/verify`.
7. Planning projection. Raise priority for eligible steps and open claims. Add a projection test. Run `bun test packages/ontology`.
8. Cleanup decision. Decide whether the tool-side receipt check in `edit.ts` stays as defence in depth or moves fully to the gate. Record the decision in the ontology README. Do not delete it before step 5 tests pass.

After each step run `bun run check`. Run `bun run boundaries` when imports change. Run `bun run static` before calling the work done.

## Test matrix

| Case                             | Setup                           | Expectation                                                |
| -------------------------------- | ------------------------------- | ---------------------------------------------------------- |
| Edit without read                | Gate wired, no receipt          | Denied. Error names the fresh receipt fact. File unchanged |
| Edit after read                  | Gate wired, fresh receipt       | Allowed. File changes                                      |
| Edit after out-of-band change    | Receipt exists, hash moved      | Denied as stale                                            |
| Write new file                   | No file entity exists           | Allowed. No receipt fact is required                       |
| Write existing file without read | File entity exists, no receipt  | Denied                                                     |
| Multi-file write, one stale      | Two targets, one fresh receipt  | Denied for the stale target fact                           |
| Unknown capability               | Pack omits the tool name        | Denied by deny-unless-annotated rule                       |
| Prose-only pack                  | No typed constraints            | Advisory only. Nothing denied by prose                     |
| Evidence after mutation          | Test passes, then an edit lands | Claim resolves stale, not supported                        |
| Fresh evidence after mutation    | Test reruns after the edit      | Claim resolves supported                                   |

## Risks and open decisions

- Checkpoint semantics. The gate can require a checkpoint fact only after the loop reliably records checkpoint entities before mutations. Split checkpoint creation from session checkpoint saving before enabling that rule.
- Write receipt rule. A write to a new file must not require a receipt. The fact function emits the vacuous case from file entity absence. Test it.
- Approval ordering. Gate denial before approval prompts changes user experience in a good way for precondition failures. It must not block the read-only command fast path in `agent/approval.ts`. Gate facts for `bash` read-only commands stay minimal.
- Shared instance rule. Hosts must pass one world model instance to both `deps.worldModel` and the constraint wrapper. Two instances would split memory from logic and reintroduce the original problem. Add a host test that fails if instances diverge.
- Pack loading. `constraintPep` merges an explicit pack list today. It needs no `extends` resolver for this spec. Runtime pack discovery stays a separate gap.
- Fact cost. The fact function scans entities per action. Session entity counts are small. Revisit only if profiling shows a problem.
- Rule sprawl. Every new rule needs a test that fails before the rule lands. Rules without tests become prose again in effect.

## Acceptance criteria

- An edit without a fresh receipt is denied in the shipped CLI path, not only in tests.
- The denial error names the missing fact.
- A read followed by the same edit succeeds.
- An out-of-band file change makes the next edit fail as stale.
- A claim backed only by pre-mutation evidence does not resolve as supported.
- `bun run static` passes.
- No second gate exists beside the policy enforcement point.

## File index

| File                                      | Role in this spec                           |
| ----------------------------------------- | ------------------------------------------- |
| `packages/ontology/src/world-model.ts`    | Entities, relations, receipt freshness      |
| `packages/ontology/src/facts.ts`          | Fact bridge from memory to rules            |
| `packages/core/src/policy/constraints.ts` | Typed rule evaluation and chaining          |
| `packages/ontology/src/packs/`            | Declared entity types and typed constraints |
| `packages/ontology/src/projection.ts`     | Fact and claim projection to the model      |
| `packages/core/src/policy/index.ts`       | One gate entry point                        |
| `packages/core/src/tools/index.ts`        | Gate call inside `runToolIn`                |
| `packages/core/src/tools/read.ts`         | Receipt write-back                          |
| `packages/core/src/tools/edit.ts`         | Hash physics and write-back                 |
| `packages/core/src/verify/verify.ts`      | Claim resolution and staleness              |
| `packages/core/src/agent/agent.ts`        | Loop write-back and ledger recording        |
| `apps/cli/src/agents.ts`                  | CLI host wiring                             |
| `apps/server/src/sessions.ts`             | Server host wiring                          |
