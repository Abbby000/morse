import { createHash } from "node:crypto";

export const UTF8_BOM = "﻿";
export const BINARY_PROBE_BYTES = 8192;

/** Stable content hash used to tell a fresh read receipt from a stale one. */
export function hashBytes(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** CRLF wins only when it is the dominant line ending; otherwise the file is LF. */
export function detectEol(text: string): "\r\n" | "\n" {
  const crlf = (text.match(/\r\n/g) ?? []).length;
  if (crlf === 0) return "\n";
  const lone = (text.match(/\n/g) ?? []).length - crlf;
  return crlf >= lone ? "\r\n" : "\n";
}

/** A NUL byte in the leading bytes means the file is not text. */
export function looksBinary(bytes: Buffer): boolean {
  return bytes.subarray(0, BINARY_PROBE_BYTES).includes(0);
}

export function stripBom(text: string): { text: string; hadBom: boolean } {
  if (text.startsWith(UTF8_BOM)) {
    return { text: text.slice(UTF8_BOM.length), hadBom: true };
  }
  return { text, hadBom: false };
}

/** Restores the file's line endings and byte-order mark around an LF body. */
export function restoreText(
  body: string,
  eol: "\r\n" | "\n",
  hadBom: boolean,
): string {
  const clean = stripBom(body).text;
  const restored = eol === "\r\n" ? clean.replace(/\n/g, "\r\n") : clean;
  return (hadBom ? UTF8_BOM : "") + restored;
}

export function describeFsError(cause: unknown, target: string): string {
  const code = (cause as NodeJS.ErrnoException | undefined)?.code;
  if (code === "ENOENT") return `no such file: ${target}`;
  if (code === "EACCES" || code === "EPERM")
    return `permission denied: ${target}`;
  if (code === "EISDIR") return `path is a directory, not a file: ${target}`;
  if (code === "ENOTDIR")
    return `a path component is not a directory: ${target}`;
  if (code === "ELOOP") return `too many links in the path: ${target}`;
  if (cause instanceof Error) return `${target}: ${cause.message}`;
  return `${target}: ${String(cause)}`;
}
