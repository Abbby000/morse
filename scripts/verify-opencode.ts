import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createConnectManager } from "@morse/connect";

const dataDir = mkdtempSync(join(tmpdir(), "morse-opencode-"));
let manager: ReturnType<typeof createConnectManager> | undefined;

try {
  manager = createConnectManager({ dataDir });

  const provider = manager.providers().find((item) => item.id === "opencode");
  assert.ok(provider, "opencode provider is not registered");
  assert.equal(provider.keyOptional, true);

  const view = await manager.addKey({ provider: "opencode", secret: "" });
  assert.equal(view.keys.length, 1);
  assert.equal(view.keys[0]?.providerId, "opencode");

  const models = view.models.filter((model) =>
    model.ref.startsWith("opencode/"),
  );
  assert.ok(models.length >= 3, `only ${models.length} opencode models found`);
  assert.ok(
    models.every((model) => model.contextWindow > 0),
    "a model reported no context window",
  );

  const target = models[0];
  assert.ok(target, "no opencode model to select");
  await manager.use(target.ref);
  const selected = await manager.view();
  assert.equal(selected.backend, "connect");
  assert.equal(selected.activeModelRef, target.ref);
  const remote = manager.remoteDeps();
  assert.ok(remote, "connect model deps were not exposed");
  const credential = await remote.credentials.access();
  const catalog = await remote.models.list();
  const model = catalog.find((item) => item.slug === target.ref);
  assert.ok(model, "selected model was missing from the catalog");

  const deltas: string[] = [];
  const output = await remote.model.streamTurn({
    history: [{ role: "user", text: "Reply with exactly: morse-free-ok" }],
    model: { slug: target.ref },
    effort: "low",
    summaries: false,
    tools: [],
    instructions: "Answer with the exact phrase requested.",
    cacheKey: "verify-opencode",
    ...credential,
    signal: new AbortController().signal,
    onDelta: (delta) => {
      if (delta.kind === "text") deltas.push(delta.text);
    },
  });
  assert.equal(output.text, "morse-free-ok");
  assert.equal(deltas.join(""), output.text);
  assert.ok(output.usage.inputTokens > 0, "no input tokens were reported");

  console.log(`opencode ok · ${models.length} models`);
  console.log(`turn ok · ${output.text} · ${output.usage.inputTokens} in`);
  console.log(models.map((model) => model.ref).join("\n"));
} finally {
  manager?.close();
  rmSync(dataDir, { recursive: true, force: true });
}
