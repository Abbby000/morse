# Client transport and security

Owns: how each client kind reaches the kernel, and the refusal rules
that keep reachability from becoming exposure. Applies to CLI, web,
and desktop alike; the kind files add chrome, never exceptions.

## Links by kind

- CLI: launcher to kernel over the local socket (Part 2). No network
  listener at all.
- Web: browser to the headless server over HTTP + SSE on loopback by
  default. Remote reachability is a tranche decision (Part 4 plan
  file), never a flag someone flips casually.
- Desktop: web client pinned to the shell's loopback origin with a
  per-launch token; all other origins refused.

## Authentication and authorization

Local socket: same-user process trust, still framed and validated.
HTTP/SSE: bearer auth on every route including the event stream;
observer vs controller is a server-side role checked per command
class, not a UI toggle. Tokens are short-lived and scoped (session,
not global); approval authority never derives from merely being
connected — it derives from the policy gate plus the attached role.

## Wave gates (decision D-12)

Remote-capable links wait for Wave 1 (injection suite green, trust
labels enforced) and Wave 2 (auth, TLS, origin checks, isolation)
together. Until then: loopback only, observer mode preferred, and the
remote-auth plan (Part 2 cleanup file) is the artifact under review.
TLS termination, token exchange, and origin allow-lists are designed
in that plan before any listener binds beyond localhost.

## Refusals that must stay boring

Unauthenticated attach: refused. Observer sending approve/steer:
refused and ledgered. Cross-origin browser attach: refused. Wrong
protocol major: structured handshake rejection (Part 2). Every refusal
is a typed protocol outcome a client can render — never a dropped
connection with no signal.

## Proof obligations

Transport tests per kind: refused unauthenticated attach, observer
refusals, origin refusal, TLS required where remote is enabled, and
token expiry mid-session forcing re-auth without losing the session.
