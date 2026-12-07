# Later surfaces plan (S3–S8)

Owns: the plan for everything after the thin local client — written now,
built only when its gates pass. This folder holds the draft; the
canonical plan file is named in the foundation path once adopted.

## Tranches

S3 local server plus web client (observer mode first); S4 container
sandbox backend with an execution-protocol worker; S5 desktop wrapper
around the web client; S6 cloud control plane provisioning isolated
workers; S7 mobile client and editor integration; S8 VM/microVM
backends with snapshot/restore. Each tranche in the draft names its
wave gate and its conformance suite before any code.

## The gate rule

No remote surface until Wave 1 (injection/faithfulness) and Wave 2
(authentication + isolation) have both passed — decision D-12 in the
foundation record. Part 2's remote-auth plan is the artifact that
keeps this honest: shapes and checks agreed on paper, nothing listening
beyond localhost until the waves say go.

## Proof obligations

Every planned slice names the suite that will judge it: surface
conformance for clients, backend conformance for executors, escape
attempts for sandboxes, tenant-separation for the control plane. A
tranche without a named suite does not enter the plan.

## Status

Plan-only by design. The draft lives with the parity work records;
promoting it into `docs/` is a single reviewed commit when the owner
wants it canonical.
