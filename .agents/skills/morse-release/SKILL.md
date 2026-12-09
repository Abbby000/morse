---
name: morse-release
description: Use when the user asks to cut a release, bump the version, tag, publish, or ship morse across the SDK embed, the TUI, the desktop and web clients, or the server, including a silent patch for users already inside a session.
---

# morse release

Read `AGENTS.md` first.
Read the Clients section in the root `README.md`.
Read `scripts/api-snapshot.json` before classifying a change.

The release script owns the version decision.
Agents and build steps only read the number it computes.
Run `bun scripts/release.ts` with no flags for a dry run.
The dry run writes nothing.

## Numbering

The release version has the form `0.1.0`.

| Part        | Meaning                                                              |
| ----------- | -------------------------------------------------------------------- |
| First `0`   | Fixed in this scheme. This skill assigns no rule for changing it.    |
| Series `1`  | The current release series. See the series rule below.               |
| Counter `0` | Release count inside the series. Every release increments it by one. |

The git tag is the version with a `v` prefix, as in `v0.1.0`.

The same string goes everywhere.
Every workspace manifest carries it.
`apps/cli/src/version.ts` carries it.
`morse --version` prints it.
The changelog heading carries it with the release date, as in `0.1.1 (2026-09-12)`.

The date is not encoded in the number.
The changelog heading and the release page carry the date.
The version answers which release came in which order.

Never hand-write a number.
`bun scripts/release.ts` computes the next version from the last tag.
`bun scripts/release.ts --write` applies that result to every manifest and to `apps/cli/src/version.ts`.
Run the dry run first and show its output to the user.
Write only after the user approves the dry run.

## Series rule

Every release increments the counter by one.
A silent patch increments the counter.
An internal fix increments the counter.
A second release on the same day increments the counter.
The day never resets the counter.

A new series starts on a coordinated release whose public surface grows or breaks.
Public surface means package exports, CLI flags, server routes, and protocol or checkpoint compatibility.

A new series increments the series part by one.
It resets the counter to `0`.

The first release is `0.1.0`.

## Separate compatibility axes

The release number is not the protocol version.
The handshake in `evals/surface-conformance.test.ts` carries its own version.
A wire break moves that version on its own rule.

The release number is not the checkpoint version.
Disk sessions in `apps/server/src/sessions.ts` carry an integer schema version.
A persisted shape change moves that integer and ships a migration.

Classify a protocol or checkpoint break as a new series.
Never ship either on the silent track.

## Coordinated track

The coordinated track releases every shipped surface under one release version.
One release carries the SDK embed, the TUI, the desktop and web clients, and the server.

Each surface row below ships only when its conformance passes.

| Surface        | Entry point               | Release check                                            |
| -------------- | ------------------------- | -------------------------------------------------------- |
| SDK embed      | `@morse/core` exports     | `bun run api` shows no unclassified surface change.      |
| TUI            | `apps/cli/src/main.ts`    | Built binary prints the release version for `--version`. |
| Server         | `apps/server/src/main.ts` | `GET /health` returns ok after the build.                |
| Web client     | Surface selector          | Blocked until the selector stops throwing.               |
| Desktop client | Surface selector          | Blocked until the selector stops throwing.               |

The web and desktop selectors throw `SurfaceNotImplementedError` today.
A coordinated release note must not claim a blocked surface.

The server accepts the previous series client for one series.
A new client pairs with an older server only inside handshake compatibility.
Print the supported pairing in the release notes.

## Silent track

A silent release is a tiny patch for users already inside an agent session.
It ships in flight and leaves the running session untouched.

Only three change classes qualify.

1. Internal fixes with no public surface change.
2. Prompt, skill, or theme text.
3. Renderer paint fixes with no event change.

Breaking exports, flags, routes, protocol, or checkpoint shape never qualify.

The apply sequence is fixed.

1. Download the patch into a temp folder.
2. Verify its hash there.
3. Rename it into place in one atomic step.
4. Swap only at a safe point between turns.
5. Keep the previous build until the new build passes its health check.
6. Roll back to the previous build on a failed check.

The swap between turns mirrors the reloadable agent in the CLI.
A run in flight blocks the swap.
New SDK embeds take the new build on the next `createAgent` call.
New server sessions take the new build.
A running server session finishes on the old build or resumes by snapshot.

A rerun of the apply step finds the target hash present and does nothing.
Crashes mid-apply leave the old build or the new build. Never half a build.

On Windows a running `morse.exe` cannot be overwritten.
The new binary waits beside it and takes over at the next launch.

Silent never means forced.
The user can defer or disable silent updates.

## Procedure

Run the units in this order.
Stop at the first red unit.

1. Run `bun scripts/release.ts` for the dry run.
2. Show the computed version and the classification.
3. Wait for the user to approve.
4. Run `bun scripts/release.ts --write` with the same flags.
5. Update the version expectation in `apps/cli/src/usage.test.ts` to the release version.
6. Write the `CHANGELOG.md` entry for the release version.
7. Run `bun scripts/release.ts --check`.
8. Run `bun run static`.
9. Run `bun test`.
10. Run `bun run docs:check`.
11. Run `bun run eval:smoke`.
12. Build every surface in the matrix and smoke each artifact.
13. Commit the release files only.
14. Tag the commit with the `v` tag.
15. Publish the release with every artifact and a SHA-256 manifest.
16. Verify the published assets by hash.

The tag push and the publish step need a fresh user go.
The dry-run approval in step 3 does not cover publishing serious artifacts silently.

A published release is immutable.
Only its title and notes can change after publishing.
A bad asset ships a fix as the next counter increment.

## Traps

The version string is identical in the tag, the manifests, and the CLI output.
Any mismatch between those places fails `bun scripts/release.ts --check`.

Concurrent agents dirty this tree often.
Stage only release files.
Never commit another agent's slice edits inside a release commit.

The CLI test pins the printed version string.
A `--write` run without the test update fails the suite.

Generated files are never hand-edited.
Run `bun run docs:generate` after manifest changes that affect generated docs.

The `bun link` install flow in the README is a development install.
It is not a release artifact.
