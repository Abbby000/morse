import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { INVARIANTS } from "./invariants.ts";

test("the registry lists thirteen invariants numbered without gaps", () => {
  expect(INVARIANTS).toHaveLength(13);
  expect(INVARIANTS.map((invariant) => invariant.id)).toEqual([
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13,
  ]);
  for (const invariant of INVARIANTS) {
    expect(invariant.name.length).toBeGreaterThan(0);
    expect(existsSync(join(import.meta.dir, "..", invariant.provenIn))).toBe(
      true,
    );
  }
});
