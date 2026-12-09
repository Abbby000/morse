import { readFileSync } from "node:fs";
import { join } from "node:path";
import { completionStatus } from "@morse/core";
import { parseLedger } from "./check-report.ts";

export type SessionEvent = Readonly<Record<string, unknown>>;

export type ReplayState = {
  readonly eventCount: number;
  readonly kinds: readonly string[];
  readonly byKind: Readonly<Record<string, number>>;
  readonly lastId: string | number | null;
  readonly cwd: string | null;
  readonly runComplete: SessionEvent | null;
};

export type ReplayVerification = {
  readonly ok: boolean;
  readonly problems: readonly string[];
  readonly state: ReplayState;
};

export function parseSessionJsonl(
  text: string,
  source = "session.jsonl",
): readonly SessionEvent[] {
  const events: SessionEvent[] = [];
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index] ?? "";
    if (raw.trim() === "") continue;
    const line = index + 1;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      throw new Error(
        `${source}:${line}: invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (
      parsed === null ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    ) {
      throw new Error(`${source}:${line}: not a JSON object`);
    }
    events.push(parsed as SessionEvent); // typed-ok: parsed passed the object guard above
  }
  return events;
}

/** Journal events carry `type`. Session envelopes carry `method`. */
function kindOf(event: SessionEvent): string {
  for (const key of ["type", "method", "kind"]) {
    const value = event[key];
    if (typeof value === "string" && value !== "") return value;
  }
  return "unknown";
}

function cwdOf(event: SessionEvent): string | null {
  const params = event["params"];
  if (params !== null && typeof params === "object" && !Array.isArray(params)) {
    const cwd = (params as Record<string, unknown>)["cwd"]; // typed-ok: params passed the object guard above
    if (typeof cwd === "string") return cwd;
  }
  const cwd = event["cwd"];
  return typeof cwd === "string" ? cwd : null;
}

export function foldSession(events: readonly SessionEvent[]): ReplayState {
  const kinds: string[] = [];
  const byKind: Record<string, number> = {};
  let lastId: string | number | null = null;
  let cwd: string | null = null;
  let runComplete: SessionEvent | null = null;
  for (const event of events) {
    const kind = kindOf(event);
    kinds.push(kind);
    byKind[kind] = (byKind[kind] ?? 0) + 1;
    const id = event["id"];
    if (typeof id === "string" || typeof id === "number") lastId = id;
    if (cwd === null) cwd = cwdOf(event);
    if (kind === "run_complete") runComplete = event;
  }
  return { eventCount: events.length, kinds, byKind, lastId, cwd, runComplete };
}

/** JSON with object keys sorted at every depth, so key order never differs. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value ?? null) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const record = value as Record<string, unknown>; // typed-ok: value passed the object guard above
  const parts = Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`);
  return `{${parts.join(",")}}`;
}

function recordedRunComplete(
  events: readonly SessionEvent[],
): SessionEvent | null {
  let found: SessionEvent | null = null;
  for (const event of events) {
    if (kindOf(event) === "run_complete") found = event;
  }
  return found;
}

function differingFields(a: ReplayState, b: ReplayState): string[] {
  const fields = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...fields].sort().filter(
    (field) =>
      stableStringify(
        (a as unknown as Record<string, unknown>)[field], // typed-ok: ReplayState fields are compared by name
      ) !== stableStringify((b as unknown as Record<string, unknown>)[field]), // typed-ok: ReplayState fields are compared by name
  );
}

export function verifyState(
  events: readonly SessionEvent[],
  candidate: ReplayState,
): readonly string[] {
  const problems: string[] = [];
  const first = foldSession(events);
  const second = foldSession(events);
  if (stableStringify(first) !== stableStringify(second)) {
    problems.push(
      `two folds differ at field(s): ${differingFields(first, second).join(", ")}`,
    );
  }
  if (stableStringify(candidate) !== stableStringify(first)) {
    problems.push(
      `state does not match a fresh fold at field(s): ${differingFields(candidate, first).join(", ")}`,
    );
  }
  const recorded = recordedRunComplete(events);
  if (stableStringify(candidate.runComplete) !== stableStringify(recorded)) {
    problems.push(
      recorded === null
        ? "runComplete is set but the session has no recorded run_complete"
        : "runComplete does not match the recorded final run_complete",
    );
  }
  return problems;
}

/**
 * Cross-checks the journal's recorded verification status against the
 * resolutions the recorded ledger re-derives. A tampered status or ledger
 * disagrees here even when the fold itself is consistent.
 */
export function verifyLedger(
  runComplete: SessionEvent | null,
): readonly string[] {
  if (runComplete === null) return [];
  const recorded = runComplete["verification"];
  const raw = runComplete["verificationLedger"];
  if (raw === undefined) {
    return recorded === undefined
      ? []
      : ["run_complete records a verification status but no verificationLedger"];
  }
  let ledger;
  try {
    ledger = parseLedger(JSON.stringify(raw));
  } catch (error) {
    return [
      `verificationLedger is malformed: ${error instanceof Error ? error.message : String(error)}`,
    ];
  }
  const derived = completionStatus(ledger);
  if (recorded !== undefined && recorded !== derived) {
    return [
      `recorded verification "${String(recorded)}" does not match the ledger replay "${derived}"`,
    ];
  }
  return [];
}

export function verifyReplay(
  events: readonly SessionEvent[],
): ReplayVerification {
  const state = foldSession(events);
  const problems = [
    ...verifyState(events, state),
    ...verifyLedger(state.runComplete),
  ];
  return { ok: problems.length === 0, problems, state };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const sessionIndex = args.indexOf("--session");
  const sessionArg = sessionIndex === -1 ? undefined : args[sessionIndex + 1];
  if (sessionIndex !== -1 && sessionArg === undefined) {
    console.error("--session needs a file path");
    process.exit(2);
  }
  const verify = args.includes("--verify");
  const sessionPath =
    sessionArg ??
    join(import.meta.dir, "..", "evals", "fixtures", "session-v1.jsonl");
  let events: readonly SessionEvent[];
  try {
    events = parseSessionJsonl(readFileSync(sessionPath, "utf8"), sessionPath);
  } catch (error) {
    console.error(
      `replay failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  }
  if (!verify) {
    console.log(stableStringify(foldSession(events)));
    process.exit(0);
  }
  const result = verifyReplay(events);
  if (!result.ok) {
    console.error(`replay verification failed for ${sessionPath}:`);
    for (const problem of result.problems) console.error(`- ${problem}`);
    process.exit(1);
  }
  console.log(
    `replay verified: ${result.state.eventCount} events, kinds [${result.state.kinds.join(", ")}], runComplete ${result.state.runComplete === null ? "none recorded" : "matches recorded final run_complete"}`,
  );
  process.exit(0);
}
