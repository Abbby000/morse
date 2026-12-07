# Client framework (CLI, web, desktop)

Status: CLI exists; web and desktop are target designs. This folder is
the separate technical home for client kinds, as requested: what every
client shares, then one file per kind, then transport/security,
rendering state, and conformance testing.

## Shared contract (all kinds)

Every client is thin (Part 2): it renders kernel events and sends
session commands, and holds no agent logic — no dispatch, no policy, no
history ownership. Clients differ in chrome, input richness, and
lifecycle; they never differ in authority. A client that cannot prove
an allowing decision in the protocol simply cannot frame the action.

Shared pieces:

- Session/event rendering from the protocol (Part 2 sibling files).
- Approval presentation: pending requests keyed by id, answerable from
  any kind, with scoped/expiring allow-always minted server-side.
- Resume by sequence: reconnect replays missed events, never dumps.
- Steer controls (Part 1 async/steer file): cancel, reprioritize,
  redirect — applied at safe points, ledgered with provenance.
- Budget discipline: bounded transcripts and buffers per client kind,
  measured by the perf-budget gate in Part 4.

## Files in this folder

- `01-cli-client.md` — the shipping terminal client and its kernel link.
- `02-web-client.md` — browser client over the local server surface.
- `03-desktop-client.md` — packaged web client with OS integration.
- `04-client-transport-security.md` — links, auth, and refusal rules.
- `05-client-rendering-state.md` — event folding and view state per kind.
- `06-client-conformance-testing.md` — one suite, every client kind.

## Build order

CLI thin client first (Part 2 exit), then web observer mode, then web
controller, then desktop packaging of the proven web client. Remote
reachability stays gated by the transport/security file's wave rules —
no kind ships remote-capable on local-only assumptions.
