import { expect, test } from "bun:test";
import { factsForAction, targetPathsOf } from "./facts";
import { entityId, fileEntityId } from "./ids";
import type { Provenance } from "./types";
import { createWorldModel } from "./world-model";

const provenance: Provenance = { source: "test", trust: "tool-data" };

function action(capability: string, params: Record<string, unknown>) {
  return { id: "a1", capability, params };
}

test("fresh read receipt emits file and fresh facts with normalized paths", () => {
  const world = createWorldModel();
  world.recordRead("src/a.ts", "hash-1");
  const facts = factsForAction(world, action("edit", { path: "./src\\a.ts" }));
  expect(facts.has("file:src/a.ts")).toBe(true);
  expect(facts.has("fresh-read-receipt:src/a.ts")).toBe(true);
  expect(facts.size).toBe(2);
});

test("stale receipt after out of band change emits no fresh fact", () => {
  const world = createWorldModel();
  world.recordRead("src/a.ts", "hash-1");
  world.observeFile("src/a.ts", "hash-2");
  const facts = factsForAction(world, action("edit", { path: "src/a.ts" }));
  expect(facts.has("fresh-read-receipt:src/a.ts")).toBe(false);
  expect(facts.has("file:src/a.ts")).toBe(true);
});

test("receipt with missing hash fields is not fresh", () => {
  const world = createWorldModel();
  world.observeFile("src/a.ts", "hash-1");
  world.addEntity({
    id: entityId("ReadReceipt:src/a.ts")!,
    type: "ReadReceipt",
    props: { file: fileEntityId("src/a.ts") },
    provenance,
  });
  const facts = factsForAction(world, action("edit", { path: "src/a.ts" }));
  expect(facts.has("fresh-read-receipt:src/a.ts")).toBe(false);
  expect(facts.has("file:src/a.ts")).toBe(true);
});

test("known file without a receipt emits only the file fact", () => {
  const world = createWorldModel();
  world.observeFile("src/a.ts", "hash-1");
  const facts = factsForAction(world, action("edit", { path: "src/a.ts" }));
  expect([...facts]).toEqual(["file:src/a.ts"]);
});

test("missing receipt and missing file emit no facts for the target", () => {
  const world = createWorldModel();
  const facts = factsForAction(world, action("write", { path: "src/new.ts" }));
  expect(facts.size).toBe(0);
});

test("multi file write emits per file facts", () => {
  const world = createWorldModel();
  world.recordRead("src/a.ts", "hash-a");
  world.recordRead("src/b.ts", "hash-b");
  const facts = factsForAction(
    world,
    action("write", {
      files: [{ path: "src/a.ts" }, { path: "src/b.ts" }],
    }),
  );
  expect(facts.has("file:src/a.ts")).toBe(true);
  expect(facts.has("fresh-read-receipt:src/a.ts")).toBe(true);
  expect(facts.has("file:src/b.ts")).toBe(true);
  expect(facts.has("fresh-read-receipt:src/b.ts")).toBe(true);
  expect(facts.size).toBe(4);
});

test("checkpoint fact follows props.file holding a file entity id", () => {
  const world = createWorldModel();
  world.observeFile("src/a.ts", "hash-1");
  world.addEntity({
    id: entityId("Checkpoint:c1")!,
    type: "Checkpoint",
    props: { file: fileEntityId("src/a.ts") },
    provenance,
  });
  const facts = factsForAction(world, action("write", { path: "src/a.ts" }));
  expect(facts.has("checkpoint:src/a.ts")).toBe(true);
});

test("checkpoint fact follows props.path holding a path", () => {
  const world = createWorldModel();
  world.observeFile("src/b.ts", "hash-1");
  world.addEntity({
    id: entityId("Checkpoint:c2")!,
    type: "Checkpoint",
    props: { path: "./src/b.ts" },
    provenance,
  });
  const facts = factsForAction(world, action("write", { path: "src/b.ts" }));
  expect(facts.has("checkpoint:src/b.ts")).toBe(true);
});

test("checkpoint for another file emits no checkpoint fact", () => {
  const world = createWorldModel();
  world.observeFile("src/a.ts", "hash-1");
  world.addEntity({
    id: entityId("Checkpoint:c3")!,
    type: "Checkpoint",
    props: { file: fileEntityId("src/other.ts"), path: "src/other.ts" },
    provenance,
  });
  const facts = factsForAction(world, action("write", { path: "src/a.ts" }));
  expect(facts.has("checkpoint:src/a.ts")).toBe(false);
});

test("action with no target paths returns an empty set without throwing", () => {
  const world = createWorldModel();
  world.recordRead("src/a.ts", "hash-1");
  const act = action("bash", { command: "ls" });
  expect(targetPathsOf(act)).toEqual([]);
  expect(factsForAction(world, act).size).toBe(0);
});

test("duplicate target paths are deduplicated after normalization", () => {
  const world = createWorldModel();
  world.recordRead("src/a.ts", "hash-1");
  const act = action("write", {
    path: "./src/a.ts",
    files: ["src\\a.ts", { path: "src/a.ts" }],
  });
  expect(targetPathsOf(act)).toEqual(["src/a.ts"]);
  const facts = factsForAction(world, act);
  expect(facts.size).toBe(2);
});

test("targetPathsOf reads path, targetPath, file, and files entries", () => {
  const act = action("edit", {
    targetPath: "src/from-target.ts",
    file: "src/from-file.ts",
    files: ["src/from-list.ts", { path: "src/from-object.ts" }, 42, null],
    other: "src/ignored.ts",
  });
  expect(targetPathsOf(act)).toEqual([
    "src/from-target.ts",
    "src/from-file.ts",
    "src/from-list.ts",
    "src/from-object.ts",
  ]);
});

test("targetPathsOf drops empty and non-string values", () => {
  const act = action("edit", {
    path: "",
    targetPath: 7,
    files: [{ path: 9 }, {}, "src/kept.ts"],
  });
  expect(targetPathsOf(act)).toEqual(["src/kept.ts"]);
});

test("claim with empty evidenceIds emits claim-open", () => {
  const world = createWorldModel();
  world.addEntity({
    id: entityId("Claim:c1")!,
    type: "Claim",
    props: { evidenceIds: [] },
    provenance,
  });
  const facts = factsForAction(world, action("bash", { command: "ls" }));
  expect(facts.has("claim-open:Claim:c1")).toBe(true);
});

test("claim linked by evidence emits no claim-open", () => {
  const world = createWorldModel();
  world.addEntity({
    id: entityId("Claim:c1")!,
    type: "Claim",
    props: { evidenceIds: ["Evidence:e1"] },
    provenance,
  });
  world.addEntity({
    id: entityId("Evidence:e1")!,
    type: "Evidence",
    props: { claimId: "Claim:c1" },
    provenance,
  });
  const facts = factsForAction(world, action("bash", { command: "ls" }));
  expect(facts.has("claim-open:Claim:c1")).toBe(false);
});

test("claim referenced by evidence claim prop emits no claim-open", () => {
  const world = createWorldModel();
  world.addEntity({
    id: entityId("Claim:c1")!,
    type: "Claim",
    props: {},
    provenance,
  });
  world.addEntity({
    id: entityId("Evidence:e1")!,
    type: "Evidence",
    props: { claim: "Claim:c1" },
    provenance,
  });
  const facts = factsForAction(world, action("bash", { command: "ls" }));
  expect(facts.has("claim-open:Claim:c1")).toBe(false);
});

test("claim with unclear linkage shape emits no claim fact", () => {
  const world = createWorldModel();
  world.addEntity({
    id: entityId("Claim:c1")!,
    type: "Claim",
    props: { subject: "tests pass" },
    provenance,
  });
  const facts = factsForAction(world, action("bash", { command: "ls" }));
  expect(facts.size).toBe(0);
});

test("a relative target absolutizes against cwd to match recorded receipts", () => {
  const world = createWorldModel();
  // Tools record reads under the absolute resolved target.
  world.recordRead("/work/repo/src/a.ts", "hash-1");
  const act = action("edit", { path: "src/a.ts" });
  expect(targetPathsOf(act, "/work/repo")).toEqual(["/work/repo/src/a.ts"]);
  const facts = factsForAction(world, act, "/work/repo");
  expect(facts.has("fresh-read-receipt:/work/repo/src/a.ts")).toBe(true);
  expect(facts.has("file:/work/repo/src/a.ts")).toBe(true);
});

test("without cwd a relative target stays relative and misses absolute receipts", () => {
  const world = createWorldModel();
  world.recordRead("/work/repo/src/a.ts", "hash-1");
  const facts = factsForAction(world, action("edit", { path: "src/a.ts" }));
  expect(facts.has("fresh-read-receipt:src/a.ts")).toBe(false);
});

test("stale receipt emits stale-read-receipt and not fresh-read-receipt", () => {
  const world = createWorldModel();
  world.recordRead("src/a.ts", "hash-1");
  world.observeFile("src/a.ts", "hash-2");
  const facts = factsForAction(world, action("edit", { path: "src/a.ts" }));
  expect(facts.has("stale-read-receipt:src/a.ts")).toBe(true);
  expect(facts.has("fresh-read-receipt:src/a.ts")).toBe(false);
});
