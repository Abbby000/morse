import { expect, test } from "bun:test";
import {
  capabilityId,
  createCapabilityCatalog,
  createCapabilityRegistry,
  type CapabilityCatalogEntry,
  type CapabilityId,
} from "./";

function capability(raw: string) {
  const id = capabilityId(raw);
  if (id === null) throw new Error(`bad test id ${raw}`);
  return { id, scope: "fs" as const, description: raw };
}

function entry(
  raw: string,
  calls: string[],
  value: string,
): CapabilityCatalogEntry<string> {
  return {
    capability: capability(raw),
    load: () => {
      calls.push(raw);
      return value;
    },
  };
}

test("registering 500 entries calls zero loaders", () => {
  const calls: string[] = [];
  const catalog = createCapabilityCatalog<string>();
  for (let i = 0; i < 500; i += 1) {
    catalog.register(entry(`cap${i}.load`, calls, `value-${i}`));
  }
  expect(calls).toEqual([]);
  expect(catalog.list()).toHaveLength(500);
  expect(catalog.list()[0]?.description).toBe("cap0.load");
});

test("resolving one entry calls exactly its loader", () => {
  const calls: string[] = [];
  const catalog = createCapabilityCatalog<string>([
    entry("fs.read", calls, "read-value"),
    entry("shell.exec", calls, "exec-value"),
    entry("network.fetch", calls, "fetch-value"),
  ]);
  const resolved = catalog.resolve("shell.exec");
  expect(String(resolved.capability.id)).toBe("shell.exec");
  expect(resolved.value).toBe("exec-value");
  expect(calls).toEqual(["shell.exec"]);
});

test("the ceiling excludes an ungranted entry that exists in the catalog", () => {
  const calls: string[] = [];
  const catalog = createCapabilityCatalog<string>([
    entry("fs.read", calls, "read-value"),
    entry("shell.exec", calls, "exec-value"),
    entry("network.fetch", calls, "fetch-value"),
  ]);
  const ceiling = createCapabilityRegistry([
    { capability: capability("fs.read"), allowed: true },
    { capability: capability("shell.exec"), allowed: false },
  ]);
  const resolved = catalog.resolveWithinCeiling(ceiling);
  expect(
    resolved.map((resolvedEntry) => String(resolvedEntry.capability.id)),
  ).toEqual(["fs.read"]);
  expect(resolved[0]?.value).toBe("read-value");
  expect(calls).toEqual(["fs.read"]);

  const fromGrants = catalog.resolveWithinCeiling([
    { capability: capability("fs.read"), allowed: true },
    { capability: capability("network.fetch"), allowed: false },
  ]);
  expect(
    fromGrants.map((resolvedEntry) => String(resolvedEntry.capability.id)),
  ).toEqual(["fs.read"]);
});

test("unknown ids fail loudly", () => {
  const catalog = createCapabilityCatalog<string>([
    entry("fs.read", [], "read-value"),
  ]);
  expect(() => catalog.resolve("fs.missing")).toThrow(
    'unknown capability id "fs.missing"',
  );
});

test("duplicate and invalid ids are rejected at registration", () => {
  const catalog = createCapabilityCatalog<string>([
    entry("fs.read", [], "read-value"),
  ]);
  expect(() => catalog.register(entry("fs.read", [], "again"))).toThrow(
    "duplicate capability id",
  );
  expect(() =>
    catalog.register({
      capability: {
        id: "Bad Id" as CapabilityId,
        scope: "fs",
        description: "bad",
      },
      load: () => "bad",
    }),
  ).toThrow("invalid capability id");
});
