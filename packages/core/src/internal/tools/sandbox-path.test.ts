import { expect, test } from "bun:test";
import { checkPath, OPEN_POLICY } from "../../sandbox";
import { resolveInside } from "./paths";

test("a sandbox policy blocks a path outside an allowed root", async () => {
  const root = "C:/work/repo";
  const policy = { ...OPEN_POLICY, allowedRoots: [root] };
  await expect(resolveInside(root, "../secret", policy)).resolves.toMatchObject(
    {
      ok: false,
    },
  );
});

test("a path inside an allowed root still resolves", async () => {
  const root = process.cwd();
  const policy = { ...OPEN_POLICY, allowedRoots: [root] };
  await expect(resolveInside(root, "README.md", policy)).resolves.toMatchObject(
    {
      ok: true,
    },
  );
});

test("the pure check agrees with the path guard", () => {
  const policy = { ...OPEN_POLICY, allowedRoots: [process.cwd()] };
  expect(checkPath(policy, process.cwd(), "../secret").allowed).toBe(false);
});
