import { expect, test } from "bun:test";
import { createLocalBackend } from "./local-backend";

test("a second client resumes from lastSeq after the first closes", () => {
  const backend = createLocalBackend();
  backend.attach({ sessionId: "s1", lastSeq: 4 });
  backend.detach({ sessionId: "s1" });
  const resumed = backend.attach({ sessionId: "s1", lastSeq: 4 });
  expect(resumed.sessionId).toBe("s1");
  expect(resumed.lastSeq).toBe(4);
});
