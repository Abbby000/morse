import type { ApprovalRequest } from "../agent/types";

/**
 * Asks the host whether a command may run. Resolving false denies it.
 */
export interface ApprovalGate {
  approve(request: ApprovalRequest): Promise<boolean>;
}
