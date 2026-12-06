import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { MorseError } from "@morse/core/errors";

const KEY_VERSION = 1;
const IV_BYTES = 12;

export type MasterKey = {
  readonly version: number;
  readonly secret: Buffer;
};

export type SealedSecret = {
  readonly iv: string;
  readonly authTag: string;
  readonly ciphertext: string;
};

export function loadMasterKey(options: {
  readonly dataDir: string;
  readonly masterKeyEnv?: string;
}): MasterKey {
  const name = options.masterKeyEnv ?? "MORSE_CONNECT_KEY";
  const fromEnv = process.env[name];
  if (fromEnv !== undefined && fromEnv !== "") {
    const secret = /^[A-Za-z0-9_-]+$/.test(fromEnv)
      ? Buffer.from(fromEnv, "base64url")
      : Buffer.alloc(0);
    if (secret.length !== 32) {
      throw new MorseError(
        "auth",
        `${name} must decode to 32 bytes of base64url`,
      );
    }
    return { version: KEY_VERSION, secret };
  }

  mkdirSync(options.dataDir, { recursive: true });
  const path = join(options.dataDir, "key");
  if (existsSync(path)) {
    const secret = readFileSync(path);
    if (secret.length !== 32) {
      throw new MorseError(
        "auth",
        `master key at ${path} is corrupt; re-add connect keys`,
      );
    }
    return { version: KEY_VERSION, secret };
  }

  const secret = randomBytes(32);
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, secret, { mode: 0o600 });
  try {
    chmodSync(temporary, 0o600);
  } catch {
    // Windows does not implement POSIX file modes.
  }
  renameSync(temporary, path);
  return { version: KEY_VERSION, secret };
}

export function seal(secret: string, key: MasterKey): SealedSecret {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key.secret, iv);
  const ciphertext = Buffer.concat([
    cipher.update(secret, "utf8"),
    cipher.final(),
  ]);
  return {
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };
}

export function decodeSealed(sealed: SealedSecret): {
  iv: Buffer;
  authTag: Buffer;
  ciphertext: Buffer;
} {
  const iv = Buffer.from(sealed.iv, "base64");
  const authTag = Buffer.from(sealed.authTag, "base64");
  const ciphertext = Buffer.from(sealed.ciphertext, "base64");
  if (
    iv.length !== IV_BYTES ||
    authTag.length !== 16 ||
    ciphertext.length === 0
  ) {
    throw new MorseError("auth", "malformed encrypted credential");
  }
  return { iv, authTag, ciphertext };
}

export function open(sealed: SealedSecret, key: MasterKey): string {
  try {
    const decoded = decodeSealed(sealed);
    const decipher = createDecipheriv("aes-256-gcm", key.secret, decoded.iv);
    decipher.setAuthTag(decoded.authTag);
    return Buffer.concat([
      decipher.update(decoded.ciphertext),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new MorseError("auth", "master key changed; re-add connect keys");
  }
}

export function fingerprint(secret: string, key: MasterKey): string {
  return createHmac("sha256", key.secret)
    .update(secret)
    .digest("hex")
    .slice(0, 32);
}
