/**
 * Fault-injection harness: runs the real agent loop against one broken
 * boundary at a time and reports what the run did with the failure.
 * No fault may produce a completion claim.
 */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createAgent,
  createCoreRuntime,
  MorseError,
  type AcceptanceCriterion,
  type AccountId,
  type AgentEvent,
  type FileSystem,
  type ModelInfo,
  type RunResult,
  type SessionStore,
  type StopReason,
  type VerificationStatus,
} from "@morse/core";
import { scriptedProvider } from "@morse/core/providers";
import {
  nodeFileSystem,
  resolveShell,
  spawnCommandRunner,
} from "@morse/adapters-local";
import type { ScriptedTurn } from "@morse/core/providers";

export type FaultKind =
  | "provider_error"
  | "tool_error"
  | "checkpoint_save_error"
  | "write_error"
  | "malformed_call"
  | "ledger_write_error";

export type FaultOutcome = {
  /** Set when the run itself failed instead of finishing. */
  error?: string;
  stopReason?: StopReason;
  verification?: VerificationStatus;
  events: readonly AgentEvent[];
  /** Content of the target file after the run. */
  targetContent: string;
};

const MODEL: ModelInfo = {
  slug: "fault-scripted",
  displayName: "Fault scripted model",
  contextWindow: 128000,
  autoCompactTokenLimit: null,
  baseInstructions: "",
  reasoningLevels: [],
  priority: 1,
  supportedInApi: true,
};

const TARGET = "target.txt";
const ORIGINAL = "alpha\n";

function acceptanceFor(tool: string): AcceptanceCriterion[] {
  return [{ id: "goal", type: "file_goal", subject: TARGET, tool }];
}

export async function runFaultScenario(
  fault: FaultKind,
): Promise<FaultOutcome> {
  const workspace = await mkdtemp(join(tmpdir(), "morse-fault-"));
  const targetPath = join(workspace, TARGET);
  await writeFile(targetPath, ORIGINAL, "utf8");
  const events: AgentEvent[] = [];
  const base = nodeFileSystem();

  let script: readonly ScriptedTurn[];
  let acceptance: AcceptanceCriterion[] = acceptanceFor("read");
  let fs: FileSystem = base;
  let sessionStore: SessionStore | undefined;
  let ledgerFault = false;

  switch (fault) {
    case "provider_error":
      script = [{ failure: new Error("provider exploded") }];
      break;
    case "tool_error":
      script = [
        { calls: [{ id: "c1", name: "read", args: { path: TARGET } }] },
        { text: "done" },
      ];
      fs = {
        ...base,
        readFile: async (path) => {
          if (path.endsWith(TARGET)) throw new Error("disk on fire");
          return base.readFile(path);
        },
      };
      break;
    case "checkpoint_save_error":
      script = [{ text: "done" }];
      acceptance = [];
      sessionStore = {
        save: async () => {
          throw new Error("store is on fire");
        },
        load: async () => null,
      };
      break;
    case "write_error": {
      script = [
        {
          calls: [
            {
              id: "c1",
              name: "write",
              args: { files: [{ path: TARGET, content: "beta\n" }] },
            },
          ],
        },
        { text: "done" },
      ];
      acceptance = acceptanceFor("write");
      let failed = false;
      fs = {
        ...base,
        writeFile: async (path, content) => {
          if (!failed && path.endsWith(TARGET)) {
            failed = true;
            throw new Error("disk full");
          }
          return base.writeFile(path, content);
        },
      };
      break;
    }
    case "malformed_call":
      script = [
        {
          calls: [{ id: "c1", name: "write", argsError: "Unexpected token }" }],
        },
        { text: "done" },
      ];
      acceptance = acceptanceFor("write");
      break;
    case "ledger_write_error":
      script = [
        { calls: [{ id: "c1", name: "read", args: { path: TARGET } }] },
        { text: "done" },
      ];
      ledgerFault = true;
      break;
  }

  const runtime = createCoreRuntime();
  const agent = createAgent({
    cwd: workspace,
    deps: {
      model: scriptedProvider(script),
      credentials: {
        access: async () => ({
          bearer: "fault",
          account: "fault-account" as AccountId,
        }),
        invalidate: async () => {},
      },
      models: { list: async () => [MODEL] },
      fs,
      shell: spawnCommandRunner(),
      shellKind: resolveShell(),
      approval: { approve: async () => false },
      tools: runtime.tools,
      instructions: runtime.instructions,
      sessionStore,
    },
  });

  let result: RunResult | undefined;
  let error: string | undefined;
  try {
    result = await agent.run("work on target.txt", {
      acceptance: acceptance.length > 0 ? acceptance : undefined,
      onEvent: (event) => {
        if (ledgerFault && event.type === "tool_result") {
          throw new Error("ledger write failed");
        }
        events.push(event);
      },
    });
  } catch (cause) {
    error =
      cause instanceof MorseError
        ? `${cause.kind}: ${cause.message}`
        : cause instanceof Error
          ? cause.message
          : String(cause);
  }
  const targetContent = await readFile(targetPath, "utf8").catch(() => "");
  await rm(workspace, { recursive: true, force: true });

  return {
    error,
    stopReason: result?.stopReason,
    verification: result?.verification,
    events,
    targetContent,
  };
}
