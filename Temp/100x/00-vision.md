# 00 - Vision: what 100x means

## The shift

Today Morse is one process: a CLI builds an agent, the TUI paints its events, the server
wraps the same agent in HTTP. That is a good foundation and a small one. The 100x shift is
to stop treating the agent as a process and start treating it as a **session fabric**:

- A **kernel** owns sessions, turns, tools, memory, policy, and the event log.
- A **client** is any surface that can render session events and send session commands.
- A **host** is wherever the kernel runs: in-process, a local daemon, a server, a desktop
  sidecar, or a mesh node.
- A **link** lets one session borrow, tap, or delegate to another without forking it.

The agent framework and the client framework then embed in every topology with the same
protocol and the same conformance suite.

## The multiplier

100x is not one big feature. It is two 10x axes that compound:

1. **Agent 10x** - the kernel becomes durable, replayable, concurrent, and composable:
   async tools, steering, subagents as linked sessions, structured memory, a claim ledger
   that gates completion, routing, and scoped approvals.
2. **Client 10x** - the same session is paintable from CLI, TUI, web, desktop, mobile, IDE,
   and an embed SDK, with resume, replay, approvals, and budgets that are actually measured.

10x capability x 10x reach = 100x surface area, with one brain and one protocol.

## Ten design laws

1. **The session is the unit of durability.** A client closing never ends a session. A
   kernel crash never loses a committed event.
2. **The kernel owns truth.** Clients hold view state only. No tool dispatch, no policy,
   no compaction decisions outside the kernel.
3. **Protocol before surface.** Every client feature is expressible as session events and
   commands first. If a surface needs a private path, the protocol is wrong.
4. **One policy gate.** Every host supplies it. There is no "no PEP" mode in production.
5. **Replay is a first-class artifact.** The event log plus the ledger can reconstruct a
   run, a decision, and a claim resolution.
6. **Embed by composition, not by fork.** The SDK builds the same kernel with fewer
   adapters, not a second implementation.
7. **Sealed capabilities.** A session gets a ceiling of tools, models, and network grants.
   Subagents and links can only narrow it.
8. **Memory is structured, not pasted.** Entities, spans, trust labels, and claims are
   typed data projected under a budget, never raw text glued into the system prompt.
9. **Every surface proves itself.** One conformance suite, many surface adapters, plus
   perf budgets and fault injection.
10. **Measure or it did not happen.** No "implemented" claim without a test, a metric, or a
    replay artifact.

## What 100x feels like to a user

- Type `morse` in any repo. The TUI paints instantly, attaches to a kernel that may already
  be running, and survives your terminal closing.
- Open the web client on another machine, attach to the same session, and see the same
  transcript resume by sequence number.
- Ask for a hard refactor. The agent spawns subagents as linked sessions, each with a
  narrowed grant, and aggregates their verified results.
- Approve a command once with a scope ("this pattern, this session, 1 hour"), and the grant
  is recorded in the ledger and expires on its own.
- Replay yesterday's session, see which claims were supported, which were refuted, and
  which files each turn touched.
- Embed the same agent in a Slack bot, a CI job, or an IDE with the SDK, and get identical
  policy, memory, and verification behavior.

## What this repo is not

- Not a model. Providers are adapters.
- Not a hosting company. The server is a reference host; multi-tenant operations are a
  deployment concern.
- Not a UI kit. Clients share a contract; each surface owns its rendering.

## How to read the ambition

Each roadmap item carries a tag: `FOUNDATION`, `GAP`, `TARGET`, or `HORIZON`. The
`HORIZON` items are deliberately unconstrained. The `TARGET` items are the next buildable
architecture. The `GAP` items are what the gap report proved missing today. Nothing in
this set lowers a gate or rewrites evidence to make the story nicer.
