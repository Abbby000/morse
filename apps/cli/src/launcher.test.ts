import { expect, test } from "bun:test";
import { createLauncher } from "./launcher";

test("the launcher starts a kernel and a separate client process over a local socket", async () => {
  const order: string[] = [];
  const kernel = {
    id: "k1",
    close: async () => {
      order.push("kernel-close");
    },
  };
  const client = {
    kernelId: "k1",
    close: async () => {
      order.push("client-close");
    },
  };

  const launcher = createLauncher({
    startKernel: async (input) => {
      order.push(`kernel:${input.cwd}`);
      return kernel;
    },
    startClient: async (input) => {
      order.push(`client:${input.kernel.id}`);
      return client;
    },
  });

  const session = await launcher.start({ cwd: "/demo" });

  expect(order).toEqual(["kernel:/demo", "client:k1"]);
  expect(session.kernel.id).toBe("k1");
  expect(session.client.kernelId).toBe("k1");

  await launcher.stop();
  expect(order).toEqual([
    "kernel:/demo",
    "client:k1",
    "client-close",
    "kernel-close",
  ]);
});
