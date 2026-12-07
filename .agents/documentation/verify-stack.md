# verify-stack: canonical copy lives in scripts/

This folder no longer carries its own copies of the stack checker.
The canonical files are `scripts/verify-stack.ts` and
`scripts/verify-stack-lib.ts`, and `STACK-GROUNDING.md` section 9
describes the script that lives there.

The two former copies in this folder were byte-identical to the
`scripts/` files when they were removed (SHA-256 matched, verified
2026-12-06). Run the checker from the repo root:

```
bun run stack:verify
```

To restore the template copies, copy the `scripts/` files back into
this folder. Do not edit a restored copy without also editing the
`scripts/` original, or delete the duplicate again.
