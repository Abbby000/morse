import type { DecisionEdgeKind, DecisionQuery } from "../domain";
import type { DecisionRecall } from "../types";

export const DECISION_CONTEXT_LIMIT = 20;

const EDGE_LABELS: Record<DecisionEdgeKind, string> = {
  follows: "led to",
  supersedes: "supersedes",
  contradicts: "contradicts",
};

const REVERSE_EDGE_LABELS: Record<DecisionEdgeKind, string> = {
  follows: "follows",
  supersedes: "superseded by",
  contradicts: "contradicted by",
};

export function formatDecisionContext(
  query: DecisionQuery,
  recall: DecisionRecall,
  limit = DECISION_CONTEXT_LIMIT,
): string {
  const decisions = recall.decisions
    .filter(
      (item) => query.status !== undefined || item.status !== "superseded",
    )
    .slice(0, limit);
  if (decisions.length === 0 && recall.actions.length === 0) return "";

  const byId = new Map(decisions.map((item) => [item.id, item]));
  const linked = new Map<string, string[]>();
  const incoming = new Map<string, string[]>();
  for (const edge of recall.edges) {
    const kind = edge.kind;
    if (byId.has(edge.parentId)) {
      const label = EDGE_LABELS[kind] ?? "relates to";
      const list = linked.get(edge.parentId) ?? [];
      list.push(`${label} ${edge.childId}`);
      linked.set(edge.parentId, list);
    } else if (byId.has(edge.childId)) {
      const label = REVERSE_EDGE_LABELS[kind] ?? "related to";
      const list = incoming.get(edge.childId) ?? [];
      list.push(`${label} ${edge.parentId}`);
      incoming.set(edge.childId, list);
    }
  }

  const target = query.scope
    ? `${query.scope.kind} ${query.scope.value}`
    : query.contentHash
      ? `content ${query.contentHash}`
      : query.sessionId
        ? `session ${query.sessionId}`
        : "this work";
  const lines = [
    `Prior decisions for ${target}:`,
    "Keep these unless new evidence contradicts them.",
  ];

  for (const decision of decisions) {
    lines.push(
      `- ${decision.id} [${decision.scopeKind}:${decision.scopeValue}] ${decision.decision}`,
    );
    lines.push(
      `  status: ${decision.status}, confidence: ${decision.confidence}`,
    );
    lines.push(`  why: ${decision.rationale}`);
    lines.push(`  evidence: ${decision.evidence}`);
    if (decision.sessionId !== null) {
      lines.push(`  session: ${decision.sessionId}`);
    }
    if (decision.checkpointId !== null) {
      lines.push(`  checkpoint: ${decision.checkpointId}`);
    }
    if (decision.contentHash !== null) {
      lines.push(`  content: ${decision.contentHash}`);
    }
    for (const relation of linked.get(decision.id) ?? []) {
      lines.push(`  ${relation}`);
    }
    for (const relation of incoming.get(decision.id) ?? []) {
      lines.push(`  ${relation}`);
    }
  }

  for (const action of recall.actions.slice(0, limit)) {
    lines.push(
      `- action ${action.id} [${action.scopeKind}:${action.scopeValue}] ${action.action}`,
    );
  }
  return lines.join("\n");
}
