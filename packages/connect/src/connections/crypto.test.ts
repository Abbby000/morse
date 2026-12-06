import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MorseError } from "@morse/core/errors";
import { decodeSealed, loadMasterKey, open, seal } from "./crypto";

const ENV_NAME = "MORSE_TEST_CONNECT_KEY";

test("an invalid base64url master key is rejected", () => {
  process.env[ENV_NAME] = "!!!!not-base64url!!!!";
  try {
    expect(() =>
      loadMasterKey({
        dataDir: join(mkdtempSync(join(tmpdir(), "morse-crypto-")), "data"),
        masterKeyEnv: ENV_NAME,
      }),
    ).toThrow(MorseError);
  } finally {
    delete process.env[ENV_NAME];
  }
});

test("seal and open round-trip a secret", () => {
  const dir = mkdtempSync(join(tmpdir(), "morse-crypto-"));
  const key = loadMasterKey({ dataDir: dir });
  expect(open(seal("sk-secret", key), key)).toBe("sk-secret");
});

test("decodeSealed rejects malformed cipher components", () => {
  expect(() =>
    decodeSealed({ iv: "AA==", authTag: "AA==", ciphertext: "QQ==" }),
  ).toThrow("malformed encrypted credential");
});
