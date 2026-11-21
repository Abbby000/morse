import type { ApprovalRequest } from "../internal/types";

/**
 * Asks the host whether a command may run. Resolving false denies it.
 */
export interface ApprovalGate {
  approve(request: ApprovalRequest): Promise<boolean>;
}
