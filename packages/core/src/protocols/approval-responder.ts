/**
 * Pending-approval registry: the seam behind approval.respond.
 *
 * A host (or the agent approval gate, once wired) calls waitForApproval
 * with an approval id; a client later calls respond(id, approved) — via
 * the session handler's approval.respond method — and the waiting promise
 * settles. In-memory only; persistence is the host's concern.
 */

export type PendingApprovalRequest = {
  readonly id: string;
  readonly sessionId: string;
  readonly params?: Readonly<Record<string, unknown>>;
};

export type ApprovalResponder = {
  /** Register a pending approval; resolves with the client's decision. */
  waitForApproval(input: PendingApprovalRequest): Promise<boolean>;
  /** Deliver a decision. Returns false when the id is unknown or settled. */
  respond(id: string, approved: boolean): boolean;
  /** Drop a pending approval without settling it. Returns false when unknown. */
  forget(id: string): boolean;
  /** True while an approval id is still awaiting a decision. */
  pending(id: string): boolean;
};

export function createApprovalResponder(): ApprovalResponder {
  const pending = new Map<
    string,
    { readonly resolve: (approved: boolean) => void }
  >();

  return {
    waitForApproval(input) {
      if (pending.has(input.id)) {
        return Promise.reject(
          new Error(`approval "${input.id}" is already pending`),
        );
      }
      return new Promise<boolean>((resolve) => {
        pending.set(input.id, { resolve });
      });
    },
    respond(id, approved) {
      const entry = pending.get(id);
      if (entry === undefined) return false;
      pending.delete(id);
      entry.resolve(approved);
      return true;
    },
    forget(id) {
      return pending.delete(id);
    },
    pending(id) {
      return pending.has(id);
    },
  };
}
