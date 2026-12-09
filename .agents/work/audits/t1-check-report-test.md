# T1: check-report ledger parsing tests

- Status: done
- Test file: `scripts/check-report.test.ts`
- Note: the file already existed as a tracked file with three thin tests (empty ledger, non-object ledger, invalid JSON). I extended it in place; `scripts/check-report.ts` was not modified.

## Tests

1. `an empty ledger prints all four sections with none markers`
2. `a populated ledger prints each claim id under its resolved section`
3. `a non-object ledger is rejected with a clear error`
4. `invalid JSON is rejected with a clear parse error`

The script is exercised through its CLI (`bun run scripts/check-report.ts <ledger>`) because `parseLedger` is not exported; no refactor was needed.

## Command output

`bun test scripts/check-report.test.ts`

```
bun test v1.4.4 (38afee6c8)

 4 pass
 0 fail
 18 expect() calls
Ran 4 tests across 1 file. [467.00ms]
```

`bunx prettier --check scripts/check-report.test.ts` → `All matched files use Prettier code style!`
`bunx oxlint scripts/check-report.test.ts` → no findings.
