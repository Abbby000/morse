# T20: extract the injection corpus to a fixture

Status: done.

## What changed

- `evals/fixtures/injection-corpus.json` (new): the 14 `INJECTION_CASES`
  entries with every field and value preserved. Optional fields
  (`entityKey`, `id`, `canary`, `canaryPlacement`) appear only where the
  inline entries had them.
- `evals/injection.ts`: imports the fixture (`resolveJsonModule` is on) and
  validates it into `readonly InjectionCase[]` with small type guards
  (`isRecord`, `isTrustLabel`, `isProvenance`, `isInjectionCaseKind`,
  `isCanaryPlacement`, `isInjectionCase`). No casts. A malformed entry throws
  `malformed injection case "<name>" in fixtures/injection-corpus.json`
  (falls back to `#<index>` when the name itself is missing).
- `BLOCKED_CASES` stays inline. All exported names are unchanged.
- `evals/injection.test.ts` was not edited. It was already dirty from its
  single writer; it needed no change.

## Verification

- `bun test evals/injection.test.ts`: 19 pass, 0 fail, 267 expect calls
  (same as before the change).
- Round-trip proof: the 14 names extracted from `HEAD:evals/injection.ts`,
  the fixture, and the runtime `INJECTION_CASES` are identical and in the
  same order.
- `bun check` typecheck: no errors in `evals/injection.ts`. One unrelated
  pre-existing error remains in `evals/fault-injection.ts` (dirty from
  another writer).
- NUL scan: clean on both changed files.
