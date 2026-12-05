import { expect, test } from "bun:test";
import { describeFsError, restoreText, stripBom, UTF8_BOM } from "./textfile";

test("restoreText never writes the BOM twice", () => {
  expect(restoreText(`${UTF8_BOM}body\n`, "\n", true)).toBe(
    `${UTF8_BOM}body\n`,
  );
  expect(restoreText(`${UTF8_BOM}body\n`, "\n", false)).toBe("body\n");
});

test("restoreText converts line endings after removing an existing BOM", () => {
  expect(restoreText(`${UTF8_BOM}one\ntwo`, "\r\n", true)).toBe(
    `${UTF8_BOM}one\r\ntwo`,
  );
});

test("stripBom reports whether a BOM was present", () => {
  expect(stripBom(`${UTF8_BOM}x`)).toEqual({ text: "x", hadBom: true });
  expect(stripBom("x")).toEqual({ text: "x", hadBom: false });
});

test("filesystem errors name the failing path", () => {
  expect(describeFsError({ code: "ENOTDIR" }, "p")).toContain("p");
  expect(describeFsError({ code: "ELOOP" }, "p")).toContain("p");
});
