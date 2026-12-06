# store

This folder owns connection persistence.
It stores connections, keys, models, decisions, and session checkpoints.
Schema, database, and mappers stay behind `index.ts`.
Other folders import the store index only.

## Start here

| File          | Owns                               |
| ------------- | ---------------------------------- |
| `index.ts`    | Store public API (`ConnectStore`)  |
| `schema.ts`   | Table shapes                       |
| `database.ts` | Database open, migrations, queries |
| `mappers.ts`  | Row to domain value conversion     |

## Rules that matter here

Migrations live with the schema change.
Read `../migrations.ts` before you touch tables.
A schema change without a migration breaks saved connections.

Keys are encrypted at rest through `../crypto.ts`.
Store rows hold cipher text and references.
Exports carry credential references.
Exports never carry token material or plain keys.

Keep mappers pure.
A row goes in.
A domain value comes out.
No queries belong in mapper files.

## Tests

```
bun test packages/connect
bun run check
bun run boundaries
```

Use a temp database path in tests.
Never point a test at a real user store.
