# Trust gates and repo hygiene

Owns: the small checkers that keep trust and truth from rotting —
injection cases, the secret canary, license scanning, and the hygiene
set (stack, boundaries, modules, generated docs, decision pointers,
manifest sync, test integrity).

## Trust gates

The injection suite drives fake instructions inside tool/external data
through the public projection API (13 cases green; 4 blocked on
ontology exports Part 3 owes). The secret canary fails when a canary
value appears in a context or log block and errors on an empty canary
instead of passing quietly; its CLI scans given blocks, with limits
stated in its header. The license checker scans installed top-level
package metadata against an allowlist, excepting first-party packages
by exact name.

## Hygiene gates

Stack verification compares the manifest against installed reality;
boundaries enforce `architecture.json`; generated docs must match
their generators; decision-trail pointers must resolve (a checker
rewrote the stale ones after the layout move); manifest sync catches
removed modules; test integrity fails when a test file or case quietly
disappears from the baseline manifest. Each gate is a root-level
checker with its own test, in the same style as the test-integrity
checker that came first.

## Proof

Every checker ships with tests proving both directions: clean tree
passes, planted violation (fake path, removed module, leaked canary,
disallowed license, deleted test) fails.
