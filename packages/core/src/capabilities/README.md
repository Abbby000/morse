# capabilities

This folder owns capability grants and checks.
A capability names one thing a tool may do.
A grant allows that thing for one agent.
Hosts build grants.
Core checks grants at dispatch.

## Start here

| File          | Owns                                                |
| ------------- | --------------------------------------------------- |
| `types.ts`    | `Capability`, `CapabilityGrant`, `CapabilityScope`  |
| `ids.ts`      | Capability id helpers                               |
| `registry.ts` | `createCapabilityRegistry`, grant lookup and checks |
| `index.ts`    | Public exports                                      |

## Rules that matter here

Absent grants mean no capability gate for that agent.
Present grants are per agent.
Do not store grants in module state.
Module state would leak grants between agents in one process.

Tool dispatch checks capabilities before it runs a tool.
A denied tool returns an unavailable result.
The model sees data it can react to.
Dispatch does not throw for a missing grant.

Hosts compose grants with `toolGrants` from the core root.
The CLI and server each build grants for their tool list.
Read `../compose.ts` before you change grant wiring.

## Tests

```
bun test packages/core/src/capabilities packages/core/src/tools
bun run check
```
