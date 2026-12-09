import { expect, test } from "bun:test";
import { entityId, fileEntityId, normalizePath } from "./ids";
import { canActAsInstruction, TRUST_LABELS, type Provenance } from "./types";
import { createWorldModel } from "./world-model";

const provenance: Provenance = { source: "read tool", trust: "tool-data" };

const file = (path: string, hash: string) => ({
  id: fileEntityId(path)!,
  type: "File",
  props: { path, hash },
  provenance,
});

test("only system/user/project trust labels may act as instructions", () => {
  expect(TRUST_LABELS).toEqual([
    "system",
    "user",
    "project",
    "model-generated",
    "tool-data",
    "external",
  ]);
  expect(canActAsInstruction("system")).toBe(true);
  expect(canActAsInstruction("user")).toBe(true);
  expect(canActAsInstruction("project")).toBe(true);
  expect(canActAsInstruction("model-generated")).toBe(false);
  expect(canActAsInstruction("tool-data")).toBe(false);
  expect(canActAsInstruction("external")).toBe(false);
});

test("entity ids require Type:key and normalize paths for files", () => {
  expect(entityId("File:src/a.ts")).not.toBeNull();
  expect(entityId("file:src/a.ts")).toBeNull();
  expect(entityId("File:")).toBeNull();
  expect(normalizePath(".\\src//a.ts")).toBe("src/a.ts");
  expect(normalizePath("./src/../src/a.ts")).toBe("src/a.ts");
  expect(normalizePath("../secret")).toBe("secret");
  expect(fileEntityId("./src/a.ts")).toBe(fileEntityId("src\\a.ts"));
  expect(fileEntityId("..")).toBeNull();
});

test("world model stores typed entities and rejects invalid duplicates", () => {
  const model = createWorldModel();
  const entry = file("src/a.ts", "hash-1");
  model.addEntity(entry);
  expect(model.entity(entry.id)).toEqual(entry);
  expect(model.entitiesByType("File")).toHaveLength(1);
  expect(model.entitiesByType("ReadReceipt")).toHaveLength(0);
  expect(() => model.addEntity(entry)).toThrow(/duplicate entity id/);
  expect(() => model.addEntity({ ...entry, id: "bad" as never })).toThrow(
    /invalid entity id/,
  );
  const list = model.entities();
  expect(list).toHaveLength(1);
  expect(list[0]).not.toBe(entry);
});

test("relations are queryable by source and name", () => {
  const model = createWorldModel();
  const a = fileEntityId("a.ts")!;
  const b = fileEntityId("b.ts")!;
  model.addRelation({
    name: "containedIn",
    from: a,
    to: b,
    provenance,
  });
  model.addRelation({ name: "other", from: a, to: b, provenance });
  expect(model.relations()).toHaveLength(2);
  expect(model.relationsFrom(a)).toHaveLength(2);
  expect(model.relationsFrom(a, "containedIn")).toHaveLength(1);
  expect(model.relationsFrom(b)).toHaveLength(0);
  expect(() =>
    model.addRelation({ name: "x", from: "bad" as never, to: b, provenance }),
  ).toThrow(/invalid relation endpoints/);
});

test("resolveFile canonicalizes paths to the stored entity", () => {
  const model = createWorldModel();
  model.addEntity(file("src/auth/index.ts", "hash-1"));
  expect(model.resolveFile("./src/auth/index.ts")?.props["hash"]).toBe(
    "hash-1",
  );
  expect(model.resolveFile("src\\auth\\index.ts")).not.toBeUndefined();
  expect(model.resolveFile("missing.ts")).toBeUndefined();
});

test("ReadReceipt staleness derives from a changed file hash", () => {
  const model = createWorldModel();
  model.addEntity(file("src/a.ts", "hash-1"));
  model.addEntity({
    id: entityId("ReadReceipt:r1")!,
    type: "ReadReceipt",
    props: { file: "src/a.ts", hash: "hash-1" },
    provenance,
  });
  const receipt = entityId("ReadReceipt:r1")!;
  expect(model.isReceiptStale(receipt)).toBe(false);

  model.addEntity(file("src/b.ts", "hash-9"));
  model.addEntity({
    id: entityId("ReadReceipt:r2")!,
    type: "ReadReceipt",
    props: { file: fileEntityId("src/b.ts"), hash: "hash-1" },
    provenance,
  });
  expect(model.isReceiptStale("ReadReceipt:r2")).toBe(true);
  expect(model.isReceiptStale("ReadReceipt:missing")).toBeUndefined();
  expect(model.isReceiptStale("File:src/a.ts")).toBeUndefined();
});
