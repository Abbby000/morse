import { expect, test } from "bun:test";
import { createAgent } from "./agent";
import type { Deps } from "./types";

function deps(): Deps {
  return {
    model: {
      streamTurn: async () => {
        throw new Error("not called");
      },
    },
    credentials: {
      access: async () => ({ bearer: "", account: "" }) as never,
      invalidate: async () => undefined,
    },
    models: { list: async () => [] },
    fs: {} as never,
    shell: {} as never,
    shellKind: "git-bash",
    approval: { approve: async () => false },
    tools: [],
    instructions: () => "",
  };
}

test("the kernel phase guards a second concurrent run", async () => {
  const agent = createAgent({ cwd: "C:/work", deps: deps() });
  const first = agent.run("one").catch(() => undefined);
  await expect(agent.run("two")).rejects.toThrow("already running");
  await first;
  expect(agent.kernelState?.().phase).toBe("done");
});
