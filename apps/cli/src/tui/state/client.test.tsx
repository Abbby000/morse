import { join } from "node:path";
import { readFileSync } from "node:fs";
import { renderToString } from "ink";
import { expect, test } from "bun:test";
import { createMorseClient } from "./client";
import { MorseTui, type InkTuiOptions } from "../shell";
import { DARK } from "@morse/ui/theme";

test("the client imports no agent symbols", () => {
  const source = readFileSync(join(import.meta.dir, "client.ts"), "utf8");
  expect(source).not.toMatch(/@morse\/core/);
});

test("renders a first frame before the socket connects", () => {
  const client = createMorseClient({} as InkTuiOptions, DARK);
  const out = renderToString(
    <MorseTui options={client.options} theme={client.theme} />,
  );
  expect(typeof out).toBe("string");
  expect(out.length).toBeGreaterThan(0);
});
