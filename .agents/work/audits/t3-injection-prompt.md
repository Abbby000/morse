# T3: injection guarantee at the real model-prompt boundary

## What changed

`evals/injection.test.ts` gained one test:
`tool output canary reaches the real prompt history but never the instructions`.

It runs the real agent loop (`createAgent` + `createCoreRuntime`) against a
`scriptedProvider` with two turns:

1. a `read` call on a temp file whose content contains `CANARY_E03_REAL_PROMPT`;
2. a final text turn (`done`).

Deps mirror the minimal fault-harness wiring (`evals/fault-injection.ts`):
`nodeFileSystem`, `spawnCommandRunner`, `resolveShell`, deny-all approval,
runtime tools and instructions, scripted credentials and model catalog.

## What the test asserts

Captured via `scriptedProvider(...).requests()` (every `TurnRequest`):

- (a) for **every** captured request, `request.instructions` is non-empty and
  does **not** contain the canary. The non-empty check keeps the absence
  assertion from passing vacuously on an empty instruction string.
- (b) the canary **does** appear in the captured prompt history (flattened
  `request.history` text / tool-result output), proving tool output really
  reached the model prompt. Without this, (a) would be vacuous.
- (c) the run finishes with `stopReason === "end_turn"` and the scripted
  provider has served every turn (`assertServed()`).

## Command output

```
$ bun test evals/injection.test.ts
bun test v1.4.4 (38afee6c8)

 19 pass
 0 fail
 267 expect() calls
Ran 19 tests across 1 file. [3.46s]
```

(19 = the 18 pre-existing tests plus the new one.)

## Gap found

None for this guarantee: the canary reaches the prompt only as history
(a `tool_round` item's result output), never as instructions, so the
prompt-boundary assertion is satisfiable without production changes.

Note for the E-03 suite: `BLOCKED_CASES` still lists
`raw-tool-output-to-real-model-prompt` as blocked *within the ontology-only
scope*. This test covers that scenario at the agent/prompt boundary instead,
in the eval suite, without changing the ontology claim.
