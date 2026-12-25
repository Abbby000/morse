import { describe, expect, test } from "bun:test";
import {
  checkpointEntity,
  claimEntity,
  commandRunEntity,
  evidenceEntity,
  fileEntity,
  goalEntity,
  planStepEntity,
  readReceiptEntity,
} from "./entities";
import { canActAsInstruction } from "./types";

describe("typed entity builders", () => {
  test("goalEntity defaults to user trust and can act as instruction", () => {
    const entity = goalEntity({ key: "g1", text: "keep tests green" });
    expect(String(entity.id)).toBe("Goal:g1");
    expect(entity.type).toBe("Goal");
    expect(entity.props["text"]).toBe("keep tests green");
    expect(canActAsInstruction(entity.provenance.trust)).toBe(true);
  });

  test("planStepEntity defaults to model-generated trust and cannot act as instruction", () => {
    const entity = planStepEntity({
      key: "s1",
      order: 1,
      state: "eligible",
      requires: ["fresh-read-receipt:src/a.ts"],
    });
    expect(String(entity.id)).toBe("PlanStep:s1");
    expect(entity.type).toBe("PlanStep");
    expect(entity.props["state"]).toBe("eligible");
    expect(entity.props["order"]).toBe(1);
    expect(canActAsInstruction(entity.provenance.trust)).toBe(false);
  });

  test("fileEntity and readReceiptEntity normalize paths and use tool-data trust", () => {
    const file = fileEntity({ path: "./src//a.ts", hash: "h1" });
    const receipt = readReceiptEntity({ path: "./src//a.ts", hash: "h1" });
    expect(String(file.id)).toBe("File:src/a.ts");
    expect(file.props["path"]).toBe("src/a.ts");
    expect(String(receipt.id)).toBe("ReadReceipt:src/a.ts");
    expect(receipt.props["hash"]).toBe("h1");
    expect(canActAsInstruction(file.provenance.trust)).toBe(false);
    expect(canActAsInstruction(receipt.provenance.trust)).toBe(false);
  });

  test("checkpointEntity, commandRunEntity, claimEntity, and evidenceEntity set canonical ids and props", () => {
    const cp = checkpointEntity({
      key: "cp1",
      path: "./src/a.ts",
      snapshotRef: "snap-1",
    });
    expect(String(cp.id)).toBe("Checkpoint:cp1");
    expect(cp.props["path"]).toBe("src/a.ts");

    const run = commandRunEntity({
      key: "cmd1",
      command: "bun test",
      exitCode: 0,
    });
    expect(String(run.id)).toBe("CommandRun:cmd1");
    expect(run.props["exitCode"]).toBe(0);

    const claim = claimEntity({ key: "c1", subject: "tests" });
    expect(String(claim.id)).toBe("Claim:c1");
    expect(claim.props["evidenceIds"]).toEqual([]);
    expect(canActAsInstruction(claim.provenance.trust)).toBe(true);

    const ev = evidenceEntity({
      key: "e1",
      subject: "tests",
      exitCode: 0,
      at: 42,
      claimId: claim.id,
    });
    expect(String(ev.id)).toBe("Evidence:e1");
    expect(ev.props["claimId"]).toBe("Claim:c1");
    expect(canActAsInstruction(ev.provenance.trust)).toBe(false);
  });
});
