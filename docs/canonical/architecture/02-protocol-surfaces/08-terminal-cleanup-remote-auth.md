# Terminal cleanup and remote auth

Owns: two promises — the terminal is always handed back intact, and no
remote surface exists until authentication and isolation have passed
their wave gates.

## Cleanup audit findings

The B-14 draft audited twelve exit paths. The TUI funnels SIGTERM and
SIGHUP into one callback and Ink restores the screen; headless mode
handles SIGINT/SIGTERM. Gaps found and owned here: the REPL's second
Ctrl+C exits via `process.exit(130)` bypassing cleanups, there is no
SIGHUP handling outside the TUI and no TUI SIGINT process handler, no
uncaught-exception handler exists in the CLI, and terminal restore is
mostly delegated to Ink with only mouse-off app-owned. The interface
verifier is the standing check for restored-terminal behaviour.

## Remote-auth plan (plan only)

Authentication, TLS transport, short-lived scoped tokens, origin
checks, and refusal of unauthenticated attaches — written down before
any socket listens beyond localhost. Building the surface waits for
Wave 1 (injection/faithfulness work) and Wave 2 (auth + isolation)
together; the plan in the draft is the gate artifact, not a timetable.

## Proof

Driven-frame tests assert the restored terminal after each signal path;
the verifier script checks exit behaviour; the auth plan names its
conformance cases before any code exists.
