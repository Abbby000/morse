import { describe, expect, test } from "bun:test";
import {
  createApprovalResponder,
  type PendingApprovalRequest,
} from "./approval-responder";

describe("createApprovalResponder", () => {
  test("respond settles the waiting promise exactly once", async () => {
    const responder = createApprovalResponder();
    const request: PendingApprovalRequest = { id: "ap-1", sessionId: "s1" };
    const waiting = responder.waitForApproval(request);
    expect(responder.pending("ap-1")).toBe(true);
    expect(responder.respond("ap-1", true)).toBe(true);
    await expect(waiting).resolves.toBe(true);
    expect(responder.pending("ap-1")).toBe(false);
    expect(responder.respond("ap-1", false)).toBe(false);
  });

  test("denial settles false; unknown ids report false", async () => {
    const responder = createApprovalResponder();
    const waiting = responder.waitForApproval({
      id: "ap-2",
      sessionId: "s1",
    });
    expect(responder.respond("nope", true)).toBe(false);
    expect(responder.respond("ap-2", false)).toBe(true);
    await expect(waiting).resolves.toBe(false);
  });

  test("a second waitForApproval with the same id rejects", async () => {
    const responder = createApprovalResponder();
    void responder.waitForApproval({ id: "ap-3", sessionId: "s1" });
    await expect(
      responder.waitForApproval({ id: "ap-3", sessionId: "s1" }),
    ).rejects.toThrow("already pending");
    responder.respond("ap-3", true);
  });
});
