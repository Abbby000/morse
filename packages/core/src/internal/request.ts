import type { Credential, CredentialSource } from "../ports/credentials";
import type { Usage } from "../internal/types";
import type { TurnOutput } from "../ports/model";
import { isTransientError, MorseError } from "./errors";
import type { Attempt, ProviderDelta } from "./events";

const TRANSIENT_RETRIES = 3;
const TRANSIENT_RETRY_DELAYS_MS: readonly number[] = [500, 1_000, 2_000];

export type ModelRequest = (
  credential: Credential,
  onDelta: (delta: ProviderDelta) => void,
) => Promise<TurnOutput>;

export type RequestWithRetryInput = {
  readonly source: CredentialSource;
  readonly signal: AbortSignal;
  readonly request: ModelRequest;
  readonly attempt: () => Attempt;
  readonly onUsage?: (usage: Usage) => void;
};

export function assertNotAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new MorseError("cancelled", "run aborted");
}

/** One retry policy for normal turns and compaction summaries. */
export async function requestWithRetry(
  input: RequestWithRetryInput,
): Promise<TurnOutput> {
  const { source, signal, request, attempt, onUsage } = input;
  let retries = 0;
  for (;;) {
    const scope = attempt();
    try {
      assertNotAborted(signal);
      const credential = await source.access();
      assertNotAborted(signal);
      const output = await request(credential, scope.onDelta);
      scope.commit();
      onUsage?.(output.usage);
      return output;
    } catch (error) {
      scope.discard();
      if (error instanceof MorseError && error.kind === "auth") {
        await source.invalidate();
        const retryScope = attempt();
        try {
          assertNotAborted(signal);
          const retry = await source.access();
          assertNotAborted(signal);
          const output = await request(retry, retryScope.onDelta);
          retryScope.commit();
          onUsage?.(output.usage);
          return output;
        } catch (retryError) {
          retryScope.discard();
          throw retryError;
        }
      }
      if (
        error instanceof MorseError &&
        isTransientError(error) &&
        retries < TRANSIENT_RETRIES
      ) {
        retries += 1;
        await sleep(TRANSIENT_RETRY_DELAYS_MS[retries - 1] ?? 0, signal);
        assertNotAborted(signal);
        continue;
      }
      throw error;
    }
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      resolve();
    }
    signal.addEventListener("abort", onAbort, { once: true });
  });
}
