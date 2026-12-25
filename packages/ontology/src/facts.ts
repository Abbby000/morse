import { normalizePath } from "./ids";
import type { WorldModel } from "./world-model";

/** The part of a proposed action that facts are derived from. */
export type FactAction = {
  readonly params: Readonly<Record<string, unknown>>;
};

const SINGLE_PATH_KEYS = ["path", "targetPath", "file"] as const;

/**
 * Target file paths an action names, normalized and deduplicated in first
 * seen order. Reads the string params `path`, `targetPath`, and `file`, plus
 * a `files` array whose entries are path strings or objects with a string
 * `path` field. Non-string values and paths that normalize to empty are
 * ignored. Normalization reuses `normalizePath` so facts agree with the
 * File entity ids the world model resolves.
 */
export function targetPathsOf(
  action: FactAction,
  cwd?: string,
): readonly string[] {
  const seen = new Set<string>();
  const paths: string[] = [];
  const add = (raw: unknown): void => {
    if (typeof raw !== "string") return;
    let normalized = normalizePath(raw);
    if (normalized === "") return;
    // normalizePath drops a leading slash. Note absoluteness before
    // it does, and restore the slash below, so facts stay absolute.
    const slashAbsolute = raw.replace(/\\/g, "/").startsWith("/");
    const driveAbsolute = /^[a-zA-Z]:\//.test(normalized);
    // Tools record receipts under the absolute resolved target. A
    // relative action path must absolutize against the dispatch cwd
    // or it can never match the receipt the read tool recorded.
    if (cwd !== undefined && cwd !== "" && !slashAbsolute && !driveAbsolute) {
      normalized = normalizePath(`${cwd}/${normalized}`);
      if (cwd.replace(/\\/g, "/").startsWith("/")) {
        normalized = `/${normalized}`;
      }
    } else if (slashAbsolute) {
      normalized = `/${normalized}`;
    }
    if (normalized === "" || seen.has(normalized)) return;
    seen.add(normalized);
    paths.push(normalized);
  };
  for (const key of SINGLE_PATH_KEYS) add(action.params[key]);
  const files = action.params["files"];
  if (Array.isArray(files)) {
    for (const entry of files) {
      if (typeof entry === "string") {
        add(entry);
      } else if (
        entry !== null &&
        typeof entry === "object" &&
        !Array.isArray(entry) &&
        "path" in entry
      ) {
        add(entry.path);
      }
    }
  }
  return paths;
}

/**
 * Normalized paths guarded by a Checkpoint entity. A checkpoint names its
 * file under `file`, as a File entity id or a path, or under `path`, as a
 * path. Both shapes are accepted because builders in the wild use both.
 */
function checkpointPaths(world: WorldModel): ReadonlySet<string> {
  const guarded = new Set<string>();
  for (const checkpoint of world.entitiesByType("Checkpoint")) {
    for (const key of ["file", "path"] as const) {
      const raw = checkpoint.props[key];
      if (typeof raw !== "string") continue;
      const stripped = raw.startsWith("File:")
        ? raw.slice("File:".length)
        : raw;
      const normalized = normalizePath(stripped);
      if (normalized !== "") guarded.add(normalized);
    }
  }
  return guarded;
}

/**
 * `claim-open:<id>` facts for claims with no linked evidence. Emitted only
 * when the linkage shape is clear: the claim carries an `evidenceIds`
 * array, or some Evidence entity carries a `claimId` or `claim` prop. A
 * claim counts as linked when an Evidence entity references it or its
 * `evidenceIds` array is non-empty. When no shape is clear, no claim facts
 * are emitted rather than guessing at an undefined linkage.
 */
function claimOpenFacts(world: WorldModel): string[] {
  const claims = world.entitiesByType("Claim");
  if (claims.length === 0) return [];
  const evidence = world.entitiesByType("Evidence");
  const shapeIsClear =
    claims.some((claim) => Array.isArray(claim.props["evidenceIds"])) ||
    evidence.some(
      (entry) =>
        typeof entry.props["claimId"] === "string" ||
        typeof entry.props["claim"] === "string",
    );
  if (!shapeIsClear) return [];
  const facts: string[] = [];
  for (const claim of claims) {
    const evidenceIds = claim.props["evidenceIds"];
    const listed =
      Array.isArray(evidenceIds) &&
      evidenceIds.some((id) => typeof id === "string" && id !== "");
    const referenced = evidence.some(
      (entry) =>
        entry.props["claimId"] === claim.id ||
        entry.props["claim"] === claim.id,
    );
    if (!listed && !referenced) facts.push(`claim-open:${claim.id}`);
  }
  return facts;
}

/**
 * Facts a proposed action can rely on, derived from memory. One `file:`
 * fact per target with a File entity, one `fresh-read-receipt:` fact per
 * target whose receipt is fresh, and one `checkpoint:` fact per guarded
 * target. Paths in facts are the normalized target paths.
 *
 * `isReceiptStale` returns undefined when hash fields are missing or the
 * file hash is unknown. That case is treated as not fresh, so a damaged
 * receipt cannot satisfy a gate. Actions naming no targets emit no file
 * facts.
 */
export function factsForAction(
  world: WorldModel,
  action: FactAction,
  cwd?: string,
): ReadonlySet<string> {
  const facts = new Set<string>();
  const guarded = checkpointPaths(world);
  for (const path of targetPathsOf(action, cwd)) {
    if (world.resolveFile(path) !== undefined) facts.add(`file:${path}`);
    const receipt = world.receiptFor(path);
    if (receipt !== undefined) {
      const stale = world.isReceiptStale(receipt.id);
      if (stale === false) facts.add(`fresh-read-receipt:${path}`);
      if (stale === true) facts.add(`stale-read-receipt:${path}`);
    }
    if (guarded.has(path)) facts.add(`checkpoint:${path}`);
  }
  for (const fact of claimOpenFacts(world)) facts.add(fact);
  return facts;
}
