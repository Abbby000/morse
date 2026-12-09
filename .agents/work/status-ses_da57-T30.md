# T30 status

State: DONE

Owned files changed:
- examples/embed-bot/README.md
- examples/embed-bot/embed-bot.ts (new, 29 lines)

Audit summary:
- Every claim, command, and import in the README was checked against packages/sdk sources and the core kernel host and session handler sources.
- Imports, runTurn shape, createSessionId and now seams, tools travel, openSession, events, unsubscribe, close idempotence, lazy factory, and host.stop path all match the landed code.
- The measured output block matches repeated reproduced runs exactly.
- The bun test packages/sdk command passes. packages/sdk/src/hosts.test.ts covers the full flow, factory reuse, and transport mapping as claimed.
- One claim was not reproducible as written. The old measured output section described a deleted scratch file inside packages/sdk. It is replaced with a run section for the committed example file.
- The test file path was corrected from a package relative path to packages/sdk/src/hosts.test.ts.

Example added:
- examples/embed-bot/embed-bot.ts is byte identical to the README walkthrough block.
- It uses a scripted runTurn only. No network. No credentials.
- Run output, exit 0:
  2 turn.accepted demo-session
  3 turn.completed demo-session
  turns: ["summarize the README"]
  session: demo-session
- The same output reproduced on 25 consecutive runs before the README edit and again after it.

Verification:
- Strict tsc run on the new file alone exited 0.
- Format check and oxlint on the new file exited 0.
- The docs test exited 0 with no failure naming these files.
- The SDK test suite exited 0 with 14 pass and 0 fail.
- The repo wide check exited 1 on two type errors outside owned scope. One is in evals/fault-injection.ts and one is in packages/sdk/src/session.test.ts. No error names examples/embed-bot. The session.test.ts error is a KernelHost literal missing the sessionProtocol method that a concurrent core change added. Owned scope forbids fixing either file.

Gap:
- The root tsconfig include list does not cover examples, so the repo wide check does not typecheck the new file. The standalone strict tsc run covers it.
