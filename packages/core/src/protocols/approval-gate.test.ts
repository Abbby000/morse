import { describe, expect, test } from "bun:test";
import { createLocalBackend } from "./local-backend";
import { createApprovalResponder } from "./approval-responder";
import { createResponderApprovalGate } from "./approval-gate";
import { createSessionHandler } from "./session-handler";
import type { SessionRequest } from "@morse/protocol";

const req = (
  method: SessionRequest["method"],
  params?: Record<string, unknown>,
  id: string | number = 1,
): SessionRequest => ({ jsonrpc: "2.0", method, params, id });

describe("createResponderApprovalGate", () => {
  test("approve registers pending and resolves with the client decision", async () => {
    const responder = createApprovalResponder();
    const gate = createResponderApprovalGate(responder, {
      sessionId: "s1",
      createApprovalId: () => "ap-1",
    });
    const asking = gate.approve({ command: "rm x", cwd: "/work" });
    expect(responder.pending("ap-1")).toBe(true);
    expect(responder.respond("ap-1", true)).toBe(true);
    await expect(asking).resolves.toBe(true);
    expect(responder.pending("ap-1")).toBe(false);
  });

  test("denial resolves false", async () => {
    const responder = createApprovalResponder();
    const gate = createResponderApprovalGate(responder, {
      sessionId: "s1",
      createApprovalId: () => "ap-2",
    });
    const asking = gate.approve({ command: "rm x", cwd: "/work" });
    responder.respond("ap-2", false);
    await expect(asking).resolves.toBe(false);
  });

  test("timeout denies and forgets the pending entry", async () => {
    const responder = createApprovalResponder();
    const gate = createResponderApprovalGate(responder, {
      sessionId: "s1",
      createApprovalId: () => "ap-3",
      timeoutMs: 20,
    });
    const asking = gate.approve({ command: "sleep 99", cwd: "/work" });
    expect(responder.pending("ap-3")).toBe(true);
    await expect(asking).resolves.toBe(false);
    expect(responder.pending("ap-3")).toBe(false);
  });

  test("full loop: handler approval.respond settles a gate approval", async () => {
    const responder = createApprovalResponder();
    const gate = createResponderApprovalGate(responder, {
      sessionId: "s1",
      createApprovalId: () => "ap-9",
    });
    const handler = createSessionHandler({
      backend: createLocalBackend(),
      kernel: {
        sessionIds: () => ["s1"],
        start: async () => {},
        runTurn: async () => {},
      },
      approvalResponder: responder,
    });
    await handler.dispatch(req("session.create", { sessionId: "s1" }));

    const asking = gate.approve({ command: "make deploy", cwd: "/work" });
    expect(responder.pending("ap-9")).toBe(true);

    const res = await handler.dispatch(
      req(
        "approval.respond",
        { sessionId: "s1", approvalId: "ap-9", approved: true },
        2,
      ),
    );
    expect(res.error).toBeUndefined();
    await expect(asking).resolves.toBe(true);
  });
});
