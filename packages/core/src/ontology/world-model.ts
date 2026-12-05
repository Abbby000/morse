import { entityId, fileEntityId, normalizePath, type EntityId } from "./ids";
import type { Entity, Provenance, Relation } from "./types";

const READ_PROVENANCE: Provenance = { source: "read tool", trust: "tool-data" };
const WRITE_PROVENANCE: Provenance = {
  source: "edit tool",
  trust: "tool-data",
};

/** The one ReadReceipt id for a path, so reads and edits agree on it. */
export function readReceiptId(path: string): EntityId | null {
  const normalized = normalizePath(path);
  if (normalized === "") return null;
  return entityId(`ReadReceipt:${normalized}`);
}

/** Session-scoped typed graph of entities and relations (ARCHITECTURE §6.2). */
export type WorldModel = {
  readonly addEntity: (entity: Entity) => void;
  readonly entity: (id: EntityId | string) => Entity | undefined;
  readonly entities: () => readonly Entity[];
  readonly entitiesByType: (type: string) => readonly Entity[];
  readonly addRelation: (relation: Relation) => void;
  readonly relations: () => readonly Relation[];
  readonly relationsFrom: (
    id: EntityId | string,
    name?: string,
  ) => readonly Relation[];
  /** Canonicalize a workspace path to its File entity. */
  readonly resolveFile: (path: string) => Entity | undefined;
  /** Derived fact: a ReadReceipt is stale when the file hash moved (§6.4). */
  readonly isReceiptStale: (id: EntityId | string) => boolean | undefined;
  /** Note the hash just seen on disk for a file, without touching receipts. */
  readonly observeFile: (path: string, hash: string) => void;
  /** Record that a file was read at this hash: fresh File fact plus receipt. */
  readonly recordRead: (path: string, hash: string) => void;
  /** The current ReadReceipt for a path, if the file was read this session. */
  readonly receiptFor: (path: string) => Entity | undefined;
};

const asId = (value: EntityId | string): EntityId | null => entityId(value);

export function createWorldModel(): WorldModel {
  const entities = new Map<EntityId, Entity>();
  const relations: Relation[] = [];

  const addEntity = (next: Entity): void => {
    const id = asId(next.id);
    if (id === null) throw new Error(`invalid entity id "${next.id}"`);
    if (entities.has(id)) throw new Error(`duplicate entity id "${id}"`);
    entities.set(id, {
      ...next,
      id,
      props: { ...next.props },
      provenance: { ...next.provenance },
    });
  };

  const upsertEntity = (next: Entity): void => {
    const id = asId(next.id);
    if (id === null) throw new Error(`invalid entity id "${next.id}"`);
    entities.set(id, {
      ...next,
      id,
      props: { ...next.props },
      provenance: { ...next.provenance },
    });
  };

  const observeFile = (path: string, hash: string): void => {
    const id = fileEntityId(path);
    if (id === null) return;
    upsertEntity({
      id,
      type: "File",
      props: { path, hash },
      provenance: WRITE_PROVENANCE,
    });
  };

  const addRelation = (next: Relation): void => {
    const from = asId(next.from);
    const to = asId(next.to);
    if (from === null || to === null) {
      throw new Error(
        `invalid relation endpoints "${next.from}" -> "${next.to}"`,
      );
    }
    relations.push({
      ...next,
      from,
      to,
      provenance: { ...next.provenance },
    });
  };

  return {
    addEntity,
    entity: (id) => {
      const key = asId(id);
      return key === null ? undefined : entities.get(key);
    },
    entities: () => [...entities.values()],
    entitiesByType: (type) =>
      [...entities.values()].filter((entity) => entity.type === type),
    addRelation,
    relations: () => [...relations],
    relationsFrom: (id, name) => {
      const key = asId(id);
      if (key === null) return [];
      return relations.filter(
        (relation) =>
          relation.from === key &&
          (name === undefined || relation.name === name),
      );
    },
    resolveFile: (path) => {
      const key = fileEntityId(path);
      return key === null ? undefined : entities.get(key);
    },
    isReceiptStale: (id) => {
      const key = asId(id);
      if (key === null) return undefined;
      const receipt = entities.get(key);
      if (receipt === undefined || receipt.type !== "ReadReceipt") {
        return undefined;
      }
      const ref = receipt.props["file"];
      const expected = receipt.props["hash"];
      if (typeof ref !== "string" || typeof expected !== "string") {
        return undefined;
      }
      const fileKey = ref.startsWith("File:") ? asId(ref) : fileEntityId(ref);
      if (fileKey === null) return undefined;
      const actual = entities.get(fileKey)?.props["hash"];
      if (typeof actual !== "string") return undefined;
      return actual !== expected;
    },
    observeFile,
    recordRead: (path, hash) => {
      const fileId = fileEntityId(path);
      const receiptId = readReceiptId(path);
      if (fileId === null || receiptId === null) return;
      upsertEntity({
        id: fileId,
        type: "File",
        props: { path, hash },
        provenance: READ_PROVENANCE,
      });
      upsertEntity({
        id: receiptId,
        type: "ReadReceipt",
        props: { file: fileId, hash },
        provenance: READ_PROVENANCE,
      });
    },
    receiptFor: (path) => {
      const id = readReceiptId(path);
      return id === null ? undefined : entities.get(id);
    },
  };
}
