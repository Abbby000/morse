/**
 * ApprovalGate producer side (A8): adapts a ToolContext approval ask to
 * the pending-approval responder registry. The agent loop calls
 * gate.approve(); the decision arrives later through the session
 * handler's approval.respond method (see session-handler.ts).
 *
 * Agent-loop wiring (passing this gate into ToolContext.approve) lands
 * when the agent zone settles; this adapter is the producer half.
 */
import type { ApprovalRequest } from "../agent/types";
import type { ApprovalGate } from "../ports/approval";
import type { ApprovalResponder } from "./approval-responder";

export function createResponderApprovalGate(
  responder: ApprovalResponder,
  opts: {
    readonly sessionId: string;
    readonly createApprovalId?: () => string;
    /** Deny by default after this many ms; the pending entry is forgotten. */
    readonly timeoutMs?: number;
  },
): ApprovalGate {
  const createApprovalId =
    opts.createApprovalId ?? (() => crypto.randomUUID());

  return {
    async approve(request: ApprovalRequest): Promise<boolean> {
      const id = createApprovalId();
      const decision = responder.waitForApproval({
        id,
        sessionId: opts.sessionId,
        params: { command: request.command, cwd: request.cwd },
      });
      if (opts.timeoutMs === undefined) return decision;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timedOut = new Promise<boolean>((resolve) => {
        timer = setTimeout(() => {
          responder.forget(id);
          resolve(false);
        }, opts.timeoutMs);
      });
      try {
        return await Promise.race([decision, timedOut]);
      } finally {
        if (timer !== undefined) clearTimeout(timer);
      }
    },
  };
}
