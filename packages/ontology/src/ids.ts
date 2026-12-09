declare const entityBrand: unique symbol;

export type EntityId = string & { readonly [entityBrand]: true };

/** Entity ids are "Type:key" so type and identity stay unambiguous. */
export function entityId(value: string): EntityId | null {
  if (!/^[A-Z][A-Za-z0-9]*:[^\s].*$/.test(value)) return null;
  return value as EntityId; // typed-ok: branded id; the regex above is the validation
}

/**
 * Normalize a workspace-relative path for entity resolution: forward slashes,
 * no leading "./", no duplicate separators, and no leading ".." escape.
 */
export function normalizePath(path: string): string {
  const parts: string[] = [];
  for (const segment of path.replace(/\\/g, "/").split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (parts.length > 0 && parts[parts.length - 1] !== "..") parts.pop();
      continue;
    }
    parts.push(segment);
  }
  return parts.join("/");
}

/** Canonical id for a File entity, so "src/a.ts" and "./src/a.ts" resolve alike. */
export function fileEntityId(path: string): EntityId | null {
  const normalized = normalizePath(path);
  if (normalized === "") return null;
  return entityId(`File:${normalized}`);
}
