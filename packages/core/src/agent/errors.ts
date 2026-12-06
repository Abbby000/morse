export type ErrorKind =
  "auth" | "network" | "provider" | "cancelled" | "unavailable";

const ERROR_CODES: Record<ErrorKind, string> = {
  auth: "AUTH",
  network: "NETWORK",
  provider: "PROVIDER",
  cancelled: "CANCELLED",
  unavailable: "UNAVAILABLE",
};

const USER_MESSAGES: Record<ErrorKind, string> = {
  auth: "Sign-in problem. Check your login and try again.",
  network: "Network problem. Check your connection and try again.",
  provider: "The model service hit a problem. Try again in a moment.",
  cancelled: "Stopped before finishing.",
  unavailable: "That is not available right now.",
};

export type MorseErrorOptions = {
  readonly code?: string;
  readonly modelMessage?: string;
  readonly userMessage?: string;
};

/**
 * One error shape for the whole agent. Every error carries a stable code,
 * a message the model can act on, and a plainer message for the user.
 * The constructor keeps its old shape; the options object only refines
 * the defaults for the kind.
 */
export class MorseError extends Error {
  readonly kind: ErrorKind;
  readonly status?: number;
  readonly code: string;
  readonly modelMessage: string;
  readonly userMessage: string;

  constructor(
    kind: ErrorKind,
    message: string,
    status?: number,
    options?: MorseErrorOptions,
  ) {
    super(message);
    this.name = "MorseError";
    this.kind = kind;
    this.status = status;
    this.code = options?.code ?? ERROR_CODES[kind];
    this.modelMessage = options?.modelMessage ?? message;
    this.userMessage = options?.userMessage ?? USER_MESSAGES[kind];
  }
}

export function isTransientError(error: MorseError): boolean {
  if (error.kind === "network") return true;
  if (error.kind !== "provider") return false;
  const status =
    error.status ?? Number(/\((\d{3})\)/.exec(error.message)?.[1] ?? 0);
  return status === 429 || status >= 500;
}
