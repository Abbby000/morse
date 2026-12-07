# Capability catalog and output discipline

Owns: keeping the model's context cheap — tools discoverable on demand
instead of all resident, and tool output capped before it reaches the
model instead of after it has already cost the tokens.

## Lazy catalog

A lazy capability catalog lists tool families cheaply and materializes
full schemas on selection. The alternative — every schema in every
prompt — taxes each turn for tools the run never calls. The catalog
stays behind the same grant discipline as dispatch (Part 1): lazy
discovery changes when schemas load, never who may call what.

## Output caps

The shell runner already caps raw bytes. The missing slice caps tool
output as the model sees it: bounded previews with a way to expand a
specific range, so a multi-thousand-line dump costs a bounded preview
instead of the whole context. Caps are part of the tool contract, so
their tests sit with the tools, and the expansion path is itself a
tool call the policy gate can see.

## Slice work here

Cap and expand tool output (gated on the shell bounds slice); make the
capability catalog lazy (gated on the constraint engine, so ontology
constraints can shape what is offered).

## Proof

Output tests assert no raw dump crosses the cap and expansion returns
exactly the requested range; catalog tests assert unselected families
cost no schema tokens.
