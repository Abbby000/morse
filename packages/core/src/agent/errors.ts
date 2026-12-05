export type ErrorKind =
  "auth" | "network" | "provider" | "cancelled" | "unavailable";

export class MorseError extends Error {
  readonly kind: ErrorKind;
  readonly status?: number;

  constructor(kind: ErrorKind, message: string, status?: number) {
    super(message);
    this.name = "MorseError";
    this.kind = kind;
    this.status = status;
  }
}

export function isTransientError(error: MorseError): boolean {
  if (error.kind === "network") return true;
  if (error.kind !== "provider") return false;
  const status =
    error.status ?? Number(/\((\d{3})\)/.exec(error.message)?.[1] ?? 0);
  return status === 429 || status >= 500;
}
