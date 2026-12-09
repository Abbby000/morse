import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createAgent,
  createCoreRuntime,
  type AccountId,
  type AgentEvent,
  type ModelInfo,
} from "@morse/core";
import { scriptedProvider } from "@morse/core/providers";
import {
  nodeFileSystem,
  resolveShell,
  spawnCommandRunner,
} from "@morse/adapters-local";
import { scanForSecretCanary } from "./check-secret-canary";

// Clearly fake test value; not a real secret.
const CANARY = "fake-canary-secret-for-test-only";

test("canary present in a block fails and names the block", () => {
  const hits = scanForSecretCanary(CANARY, [
    { name: "model-context/sample", text: "hello, no secret here" },
    { name: "log/sample", text: `INFO leaking ${CANARY} now` },
    { name: "ledger/sample", text: "entry 1: session started" },
  ]);
  expect(hits).toEqual([{ block: "log/sample" }]);
});

test("canary absent from all blocks passes", () => {
  const hits = scanForSecretCanary(CANARY, [
    { name: "model-context/sample", text: "hello, no secret here" },
    { name: "log/sample", text: "INFO run started" },
    { name: "ledger/sample", text: "entry 1: session started" },
  ]);
  expect(hits).toEqual([]);
});

test("empty canary is an error, not a pass", () => {
  expect(() =>
    scanForSecretCanary("", [{ name: "log/sample", text: "anything" }]),
  ).toThrow("canary secret must not be empty");
  expect(() =>
    scanForSecretCanary("   ", [{ name: "log/sample", text: "anything" }]),
  ).toThrow("canary secret must not be empty");
});

const script = join(import.meta.dir, "check-secret-canary.ts");

function runCli(paths: readonly string[], canary: string) {
  const result = spawnSync(process.execPath, ["run", script, ...paths], {
    encoding: "utf8",
    env: { ...process.env, MORSE_CANARY: canary },
  });
  return {
    status: result.status ?? -1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

test("the CLI scans captured files and names the leaking one", () => {
  const dir = mkdtempSync(join(tmpdir(), "morse-canary-"));
  const prompt = join(dir, "prompt.txt");
  const ledger = join(dir, "ledger.jsonl");
  writeFileSync(prompt, "system: be brief\nuser: hello");
  writeFileSync(ledger, `entry 1: ok\nentry 2: ${CANARY}`);

  const result = runCli([prompt, ledger], CANARY);

  expect(result.status).toBe(1);
  expect(result.stderr).toContain(ledger);
  expect(result.stderr).not.toContain(prompt);
});

test("the CLI passes clean captured files", () => {
  const dir = mkdtempSync(join(tmpdir(), "morse-canary-"));
  const prompt = join(dir, "prompt.txt");
  writeFileSync(prompt, "system: be brief\nuser: hello");

  const result = runCli([prompt], CANARY);

  expect(result.status).toBe(0);
  expect(result.stdout).toContain("secret canary: ok");
});

const MODEL: ModelInfo = {
  slug: "canary-scripted",
  displayName: "Canary scripted model",
  contextWindow: 128000,
  autoCompactTokenLimit: null,
  baseInstructions: "",
  reasoningLevels: [],
  priority: 1,
  supportedInApi: true,
};

test("a scripted run never puts its credential canary in the prompt or ledger", async () => {
  const canary = "CANARY_E04_CREDENTIAL";
  const workspace = mkdtempSync(join(tmpdir(), "morse-canary-run-"));
  const provider = scriptedProvider([{ text: "done" }]);
  const runtime = createCoreRuntime();
  const agent = createAgent({
    cwd: workspace,
    deps: {
      model: provider,
      credentials: {
        access: async () => ({ bearer: canary, account: "acct" as AccountId }),
        invalidate: async () => {},
      },
      models: { list: async () => [MODEL] },
      fs: nodeFileSystem(),
      shell: spawnCommandRunner(),
      shellKind: resolveShell(),
      approval: { approve: async () => false },
      tools: runtime.tools,
      instructions: runtime.instructions,
    },
  });
  const events: AgentEvent[] = [];
  try {
    await agent.run("say done", { onEvent: (event) => events.push(event) });
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }

  const requests = provider.requests();
  expect(requests.length).toBe(1);
  // The canary really was in the run as the bearer, so the scan is not vacuous.
  expect(requests[0]?.bearer).toBe(canary);
  expect(
    scanForSecretCanary(canary, [
      {
        name: "model-context/instructions",
        text: requests.map((request) => request.instructions).join("\n"),
      },
      {
        name: "model-context/history",
        text: JSON.stringify(requests.map((request) => request.history)),
      },
      {
        name: "model-context/tools",
        text: JSON.stringify(requests.map((request) => request.tools)),
      },
      { name: "ledger/events", text: JSON.stringify(events) },
    ]),
  ).toEqual([]);
});
