# Trust labels and provenance

Owns: the rule that data is data — tool output and external text can
never act as instructions, however loudly they phrase themselves — and
the record of where every claim and observation came from.

## Labels

Projected context carries trust per span. System and genuine user turns
may instruct; `tool-data` and `external` spans may not, and the
projection refuses to present them in the instructions section. The
injection suite (Part 4) drives fake system/user markers inside tool
output through this rule: 13 cases pass today, 4 are blocked on missing
exports this folder still owes — raw-text span ingestion, a
rendered-field sanitizer, free-text projection, and a message-span
classifier for real chat history.

## Provenance

Claims and observations carry who produced them (model, tool, user,
external source), when, and under which entity ids. False completion —
claiming done without evidence — is detectable precisely because
provenance separates "the model said so" from "a tool observed so".

## Slice work here

Trust labels on projected context; provenance on claims/observations;
close the injection suite's four blocked cases by adding the missing
ontology exports, then promote those cases from blocked to run.

## Proof

Injection suite green including formerly blocked cases; provenance
tests assert a claim without an observing tool resolves unverified.
