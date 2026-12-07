# Policy enforcement point

Owns: the single decision every action must earn before it is
dispatched. No allowing decision means no execution request exists —
the failure mode is closed by construction, not by convention.

## The ten-step shape

The execution protocol frames each action through ordered steps:
identify the action, gather inputs (capability grant, fresh read
receipt, sandbox verdict, ontology constraints from Part 3), evaluate
policy, and only then frame the request. Inputs feed the decision;
they are not side gates. Adding a second gate beside this one is how
drift starts, so new checks become new inputs here.

## Who decides

Adapters and hosts register policy through this point; the runtime
migrates onto it rather than inventing parallel checks. Untrusted
tools, packs, and plugins stay denied until annotated — annotation is
an input to the decision, never a bypass around it.

## Slice work here

Define the enforcement-point interface and dispatch; prove a rogue
adapter with no grant is denied exactly like a built-in tool would be;
typed errors so a denial is readable by both the model (retryable
guidance) and the user (plain reason).

## Proof

Policy tests show allow → dispatch returns a request, deny/no-decision
→ dispatch returns nothing, and `createExecutionRequest` refuses a
request lacking an allowing decision.
