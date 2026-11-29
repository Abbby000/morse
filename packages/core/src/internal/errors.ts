export type ErrorKind =
  "auth" | "network" | "provider" | "cancelled" | "unavailable";

export class MorseError extends Error {
  readonly kind: ErrorKind;

  constructor(kind: ErrorKind, message: string) {
    super(message);
    this.name = "MorseError";
    this.kind = kind;
  }
}
