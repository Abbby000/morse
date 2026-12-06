import { expect, test } from "bun:test";
import { checkLicenses } from "./check-licenses";

test("an allowed license passes", () => {
  const violations = checkLicenses([
    { name: "pkg-a", license: "MIT" },
    { name: "pkg-b", license: "Apache-2.0" },
    { name: "pkg-c", license: "BSD-3-Clause" },
  ]);
  expect(violations).toEqual([]);
});

test("a disallowed license fails and names the package", () => {
  const violations = checkLicenses([
    { name: "pkg-ok", license: "MIT" },
    { name: "pkg-x", license: "GPL-3.0-only" },
  ]);
  expect(violations).toEqual(['pkg-x: license "GPL-3.0-only" is not allowed']);
});

test("a missing license fails and names the package", () => {
  const violations = checkLicenses([
    { name: "pkg-null", license: null },
    { name: "pkg-undefined" },
    { name: "pkg-empty", license: "" },
  ]);
  expect(violations).toEqual([
    "pkg-null: missing license",
    "pkg-undefined: missing license",
    "pkg-empty: missing license",
  ]);
});

test("an exception passes only when listed by exact package name", () => {
  const record = { name: "pkg-x", license: "GPL-3.0-only" };
  expect(checkLicenses([record], new Set(["pkg-x"]))).toEqual([]);
  expect(checkLicenses([record], new Set(["pkg"]))).toEqual([
    'pkg-x: license "GPL-3.0-only" is not allowed',
  ]);
  expect(checkLicenses([record], new Set(["PKG-X"]))).toEqual([
    'pkg-x: license "GPL-3.0-only" is not allowed',
  ]);
  expect(checkLicenses([record], new Set(["other-pkg"]))).toEqual([
    'pkg-x: license "GPL-3.0-only" is not allowed',
  ]);
});

test("the default exceptions cover the first-party workspace packages", () => {
  expect(checkLicenses([{ name: "@morse/core", license: null }])).toEqual([]);
  expect(checkLicenses([{ name: "@morse/core-extra", license: null }])).toEqual(
    ["@morse/core-extra: missing license"],
  );
});
