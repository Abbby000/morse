import { createHash, randomUUID } from "node:crypto";
import { isAbsolute, resolve } from "node:path";
import { z } from "zod";
import {
  defineTool,
  type ToolContext,
  type ToolEntry,
  type ToolResult,
} from "@morse/core";
import type { SessionStore } from "@morse/core";
import {
  DECISION_EDGE_KINDS,
  DECISION_SCOPE_KINDS,
  DECISION_STATUSES,
  type DecisionScopeKind,
} from "../domain";
import type { DecisionStore } from "../types";

const ScopeKindSchema = z.enum(DECISION_SCOPE_KINDS);
const StatusSchema = z.enum(DECISION_STATUSES);
const EdgeKindSchema = z.enum(DECISION_EDGE_KINDS);

const RecordDecisionArgsSchema = z.strictObject({
  decision: z.string().min(1),
  rationale: z.string().min(1),
  evidence: z.string().min(1),
  scopeKind: ScopeKindSchema.default("repo"),
  scopeValue: z.string().min(1).optional(),
  contentPath: z.string().min(1).optional(),
  parentId: z.string().min(1).optional(),
  edgeKind: EdgeKindSchema.default("follows"),
  status: StatusSchema.default("accepted"),
  confidence: z.number().min(0).max(1).default(1),
  id: z.string().min(1).optional(),
});

const RecallDecisionsArgsSchema = z.strictObject({
  scopeKind: ScopeKindSchema.optional(),
  scopeValue: z.string().min(1).optional(),
  contentPath: z.string().min(1).optional(),
  contentHash: z.string().min(1).optional(),
  sessionId: z.string().min(1).optional(),
  checkpointId: z.string().min(1).optional(),
  status: StatusSchema.optional(),
  limit: z.number().int().min(1).max(100).default(20),
});

const RecordActionArgsSchema = z.strictObject({
  action: z.string().min(1),
  evidence: z.string().min(1),
  scopeKind: ScopeKindSchema.default("path"),
  scopeValue: z.string().min(1).optional(),
  contentPath: z.string().min(1).optional(),
  decisionId: z.string().min(1).optional(),
  status: StatusSchema.default("accepted"),
  sessionId: z.string().min(1).optional(),
  id: z.string().min(1).optional(),
});

export type DecisionToolOptions = {
  readonly sessionId: string;
  readonly checkpointId?: () => string | undefined;
  readonly now?: () => Date;
};

export type DecisionContextOptions = {
  readonly limit?: number;
};

type ContentHashResult = {
  readonly hash?: string;
  readonly error?: string;
};

function sha256(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function stableId(prefix: string, parts: readonly string[]): string {
  return `${prefix}_${sha256(parts.join("\u0000")).slice(0, 24)}`;
}

function pathIn(cwd: string, value: string): string {
  return isAbsolute(value) ? value : resolve(cwd, value);
}

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

async function hashPath(
  ctx: ToolContext,
  value: string,
): Promise<string | null> {
  try {
    const bytes = await ctx.fs.readFile(pathIn(ctx.cwd, value));
    return sha256(bytes);
  } catch {
    return null;
  }
}

async function contentHashFor(
  ctx: ToolContext,
  scopeKind: DecisionScopeKind,
  scopeValue: string,
  contentPath: string | undefined,
): Promise<ContentHashResult> {
  if (contentPath !== undefined) {
    const hash = await hashPath(ctx, contentPath);
    return hash === null
      ? { error: `cannot read contentPath "${contentPath}"` }
      : { hash };
  }
  if (scopeKind === "path") {
    const hash = await hashPath(ctx, scopeValue);
    return hash === null ? {} : { hash };
  }
  if (scopeKind === "content") return { hash: sha256(scopeValue) };
  return {};
}

function scopeValueFor(
  ctx: ToolContext,
  scopeKind: DecisionScopeKind,
  value: string | undefined,
  fallback: string,
): string | null {
  if (value !== undefined) return value;
  if (scopeKind === "repo") return ctx.cwd;
  if (fallback !== "") return fallback;
  return null;
}

export function createDecisionTools(
  store: DecisionStore,
  options: DecisionToolOptions,
): readonly ToolEntry[] {
  const now = options.now ?? (() => new Date());

  return [
    defineTool({
      name: "record_decision",
      description:
        "Record a decision with its rationale and evidence. Defaults to the current repo scope. For a path scope, the file hash is stored automatically, or pass contentPath to hash another file. Pass parentId and edgeKind to link this decision to an earlier one. Repeating the same decision updates the same row instead of adding a duplicate.",
      schema: RecordDecisionArgsSchema,
      async execute(args, ctx) {
        const scopeValue = scopeValueFor(
          ctx,
          args.scopeKind,
          args.scopeValue,
          args.contentPath ?? "",
        );
        if (scopeValue === null) {
          return {
            ok: false,
            error: "scopeValue is required for path and content decisions",
          };
        }
        if (
          args.parentId !== undefined &&
          !store.list({}).some((item) => item.id === args.parentId)
        ) {
          return {
            ok: false,
            error: `unknown parent decision "${args.parentId}"`,
          };
        }
        const contentHash = await contentHashFor(
          ctx,
          args.scopeKind,
          scopeValue,
          args.contentPath,
        );
        if (contentHash.error !== undefined) {
          return { ok: false, error: contentHash.error };
        }
        const id =
          args.id ??
          stableId("dec", [
            args.scopeKind,
            pathIn(ctx.cwd, scopeValue),
            args.decision.trim(),
            args.rationale.trim(),
          ]);
        const row = store.save({
          id,
          scopeKind: args.scopeKind,
          scopeValue,
          decision: args.decision,
          rationale: args.rationale,
          evidence: args.evidence,
          createdAt: now().toISOString(),
          status: args.status,
          confidence: args.confidence,
          sessionId: options.sessionId,
          checkpointId: options.checkpointId?.(),
          contentHash: contentHash.hash,
        });
        if (args.parentId !== undefined) {
          store.addEdge({
            parentId: args.parentId,
            childId: row.id,
            kind: args.edgeKind,
            createdAt: row.createdAt,
          });
        }
        const links =
          args.parentId === undefined
            ? ""
            : ` Linked from ${args.parentId} with ${args.edgeKind}.`;
        return {
          ok: true,
          output: `Recorded ${row.id} [${row.scopeKind}:${row.scopeValue}].${links}`,
        };
      },
    }),
    defineTool({
      name: "recall_decisions",
      description:
        "Recall prior decisions and actions. Use a repo scope for the whole tree, a path scope for one file or directory, a contentPath to find decisions by file content after a rename, or a sessionId to see what one session decided. Superseded decisions are hidden unless status is set to superseded.",
      schema: RecallDecisionsArgsSchema,
      async execute(args, ctx) {
        let contentHash = args.contentHash;
        if (args.contentPath !== undefined) {
          const hash = await hashPath(ctx, args.contentPath);
          if (hash === null) {
            return {
              ok: false,
              error: `cannot read contentPath "${args.contentPath}"`,
            };
          }
          contentHash = hash;
        }
        let scope:
          | { readonly kind: DecisionScopeKind; readonly value: string }
          | undefined;
        if (args.scopeKind !== undefined) {
          const value = scopeValueFor(ctx, args.scopeKind, args.scopeValue, "");
          if (value === null) {
            return {
              ok: false,
              error: "scopeValue is required for path and content scopes",
            };
          }
          scope = { kind: args.scopeKind, value };
        } else if (args.scopeValue !== undefined) {
          scope = { kind: "path", value: args.scopeValue };
        }
        const query = {
          ...(scope === undefined ? {} : { scope }),
          ...(contentHash === undefined ? {} : { contentHash }),
          ...(args.sessionId === undefined
            ? {}
            : { sessionId: args.sessionId }),
          ...(args.checkpointId === undefined
            ? {}
            : { checkpointId: args.checkpointId }),
          ...(args.status === undefined ? {} : { status: args.status }),
          limit: args.limit,
        };
        const output = store.context(query);
        return {
          ok: true,
          output:
            output.length === 0
              ? "No prior decisions or actions matched."
              : output,
        };
      },
    }),
    defineTool({
      name: "record_action",
      description:
        "Record what changed and link it to the decision that caused it. Use this after edits or commands so a later agent can see both what happened and why. Repeating the same action updates the same row.",
      schema: RecordActionArgsSchema,
      async execute(args, ctx) {
        const scopeValue = scopeValueFor(
          ctx,
          args.scopeKind,
          args.scopeValue,
          args.contentPath ?? "",
        );
        if (scopeValue === null) {
          return {
            ok: false,
            error: "scopeValue is required for path and content actions",
          };
        }
        if (
          args.decisionId !== undefined &&
          !store.list({}).some((item) => item.id === args.decisionId)
        ) {
          return { ok: false, error: `unknown decision "${args.decisionId}"` };
        }
        const contentHash = await contentHashFor(
          ctx,
          args.scopeKind,
          scopeValue,
          args.contentPath,
        );
        if (contentHash.error !== undefined) {
          return { ok: false, error: contentHash.error };
        }
        const id =
          args.id ??
          stableId("act", [
            args.scopeKind,
            pathIn(ctx.cwd, scopeValue),
            args.action.trim(),
            args.evidence.trim(),
          ]);
        const row = store.saveAction({
          id,
          action: args.action,
          evidence: args.evidence,
          scopeKind: args.scopeKind,
          scopeValue,
          createdAt: now().toISOString(),
          sessionId: args.sessionId ?? options.sessionId,
          checkpointId: options.checkpointId?.(),
          contentHash: contentHash.hash,
          decisionId: args.decisionId,
        });
        return {
          ok: true,
          output: `Recorded action ${row.id} [${row.scopeKind}:${row.scopeValue}].`,
        };
      },
    }),
  ];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function pathsForTool(name: string, args: unknown, cwd: string): string[] {
  if (!isRecord(args)) return [];
  if (name === "read" || name === "edit") {
    return typeof args["path"] === "string" && args["path"].length > 0
      ? [pathIn(cwd, args["path"])]
      : [];
  }
  if (name === "list") {
    return typeof args["path"] === "string" && args["path"].length > 0
      ? [pathIn(cwd, args["path"])]
      : [];
  }
  if (name === "write" && Array.isArray(args["files"])) {
    return args["files"].flatMap((file) =>
      isRecord(file) &&
      typeof file["path"] === "string" &&
      file["path"].length > 0
        ? [pathIn(cwd, file["path"])]
        : [],
    );
  }
  return [];
}

export function withDecisionContext(
  tools: readonly ToolEntry[],
  store: DecisionStore,
  options: DecisionContextOptions = {},
): readonly ToolEntry[] {
  return tools.map((tool) => {
    const paths = PATH_AWARE_TOOLS.has(tool.name);
    if (!paths) return tool;
    return {
      ...tool,
      async execute(args: unknown, ctx: ToolContext): Promise<ToolResult> {
        const result = await tool.execute(args, ctx);
        if (!result.ok) return result;
        const related = [...new Set(pathsForTool(tool.name, args, ctx.cwd))]
          .map((path) =>
            store.context({
              scope: { kind: "path", value: path },
              ...(options.limit === undefined ? {} : { limit: options.limit }),
            }),
          )
          .filter((text) => text.length > 0)
          .join("\n\n");
        if (related.length === 0 || result.output.includes(related))
          return result;
        return { ok: true, output: `${result.output}\n\n${related}` };
      },
    };
  });
}

const PATH_AWARE_TOOLS = new Set(["read", "edit", "write", "list"]);

export function trackDecisionSession(
  store: DecisionStore,
  sessionStore: SessionStore,
  sessionId: string = randomUUID(),
): {
  readonly sessionId: string;
  readonly checkpointId: () => string | undefined;
  readonly sessionStore: SessionStore;
} {
  let checkpointId: string | undefined;
  return {
    sessionId,
    checkpointId: () => checkpointId,
    sessionStore: {
      async save(checkpoint) {
        const ref = await sessionStore.save(checkpoint);
        checkpointId = ref.id;
        store.linkCheckpoint(sessionId, ref.id);
        return ref;
      },
      async load(id) {
        return sessionStore.load(id);
      },
      async list() {
        return sessionStore.list === undefined ? [] : sessionStore.list();
      },
      async prune(keep = 10) {
        return sessionStore.prune === undefined ? 0 : sessionStore.prune(keep);
      },
    },
  };
}
