# Ontology A/B report (D-07)

Status 2026-12-09: pre-registered. No runs recorded yet. The design requires
kill criteria fixed before the experiment starts, not after seeing numbers.

## Question

Do the ontology packs earn their context cost? Same tasks, same budgets,
ontology constraints on versus off. If they do not earn it, the honest outcome
is to thin or remove them.

## Protocol

- Task set: the smoke tasks (`plain-answer`, `read-evidence`,
  `code-workspace-read`, `failed-read-is-refuted`) first, then a larger set if
  the smoke set cannot separate the arms. The smoke set is small, so a tie
  there is expected and is not a verdict.
- Both arms get the same task text, the same model catalog entry, the same
  turn and token limits, and the same scripted provider script.
- Arm A: ontology on. A world model is supplied and its projection enters the
  prompt.
- Arm B: ontology off. The same world model is supplied but the projection is
  skipped. This isolates the projection, not the pack data.
- Five runs per task per arm. Record pass or fail, input tokens, output
  tokens, cost when prices are configured, and wall time for every run.

## Kill criteria (fixed before the first run)

1. Thin or remove the packs if Arm A's pass rate is not at least 10 percentage
   points better than Arm B's while Arm A spends more input tokens.
2. Keep the packs only if Arm A is at least as accurate and the input-token
   cost per passed task is not more than 15 percent higher than Arm B's.
3. Treat any difference smaller than the observed run-to-run spread as noise.
   A difference inside the spread is not a win.
4. A crash, a context-limit stop, or a task whose output is nondeterministic
   invalidates that run. Record it. Do not rerun selectively until it passes.

## Decision rule

- Ontology wins: criterion 2 holds and criterion 1 does not fire.
- Ontology loses: criterion 1 fires.
- Inconclusive: the spread swallows the difference. Record it and raise the
  run count before deciding. Never lower the criteria to declare a win.

## Results

### 2026-12-09 scripted context-cost run

Command `bun evals/compare.ts`: 5 runs per arm, a world model with 20 File
entities, scripted provider, same prompt and budgets.

| Arm | Runs | Passed | Mean instructions chars |
| --- | ---- | ------ | ----------------------- |
| ontology on | 5 | 5 | 2208 |
| ontology off | 5 | 5 | 1111 |

Projection cost: 1097 chars per turn, 98.7 percent over the off arm, about 274
tokens at the repo's 4 chars per token estimate.

Verdict. Accuracy is not decidable here, because the scripted provider answers
identically in both arms. The cost side is measured: at 20 entities the
projection roughly doubles the instruction text. Under criterion 2 the
ontology must buy accuracy to justify that cost, and this run cannot show it.
A real-model run, which needs provider credentials, is still required.
