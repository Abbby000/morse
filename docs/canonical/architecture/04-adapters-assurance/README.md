# Part 4 — Adapters and assurance

Question this part answers: does the framework work with real providers,
real filesystems, and real pressure — and can anyone prove it?

Core defines ports; hosts compose adapters. This part owns those
adapters (model provider with auth/catalog/SSE, local filesystem/shell/
session store, and the connect package for remote providers and saved
connections), the efficiency work inside the loop's reach (lazy
catalog, output caps, routing), and every gate that keeps the repo
honest: stack verification, boundaries, generated-docs sync, decision
pointers, manifest sync, test integrity, secret canary, licenses,
injection cases, benchmarks, and the later-surfaces plan.

## Files in this folder

- `01-provider-adapters.md` — model provider, auth, catalog, streaming.
- `02-local-adapters.md` — filesystem, shell runner, platform, sessions.
- `03-connect-remote-providers.md` — saved connections and credentials.
- `04-capability-catalog-output.md` — lazy catalog and output caps.
- `05-evals-benchmarks.md` — eval runner, variance, perf budgets.
- `06-trust-gates-hygiene.md` — injection, canary, licenses, repo gates.
- `07-routing-and-efficiency.md` — shadow routing and the A/B criteria.
- `08-later-surfaces-plan.md` — S3–S8 tranches behind their wave gates.

## Slice order inside the part

Adapters already landed; assurance gates accrete beside them. Output
caps and the lazy catalog come before routing experiments. The
ontology on/off comparison (kill criteria recorded in advance) closes
the part's measurement story.

## Exit gate

The dogfooding table: zero open P0 core findings, fault injection
green, invariants+rollback green, eval smoke stable five runs,
long-session context passing, full replay identical, and no open
P0/P1 interface findings.
