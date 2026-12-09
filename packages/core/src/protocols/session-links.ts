/**
 * Session links (Temp/100x/05 §Session links): tap, borrow, delegate.
 *
 * A link connects a parent session to a child/target session with a grant
 * set narrowed to the mode's ceiling. Revocation is immediate: allows()
 * is false from the moment revoke() lands. Delegated children created via
 * markDelegated carry claim provenance back to the parent (recorded here,
 * enforced by the ledger/A6 integration later).
 *
 * Registry only — no protocol methods yet; link.* wire methods wait for
 * the P0 protocol split so shapes do not churn twice. Read helpers
 * (tapSessionEvents, queryBorrowedWorld) consume links today.
 */
import {
  projectWorldModel,
  type ProjectionInput,
  type WorldProjection,
} from "../ontology/projection";
import type { WorldModel } from "../ontology/world-model";
import type {
  SessionEvent,
  SessionProtocol,
  SessionResponse,
} from "./session";

export type SessionLinkMode = "tap" | "borrow" | "delegate";

export type SessionLink = {
  readonly id: string;
  readonly mode: SessionLinkMode;
  readonly parentSessionId: string;
  readonly childSessionId?: string;
  readonly grants: readonly string[];
  readonly createdAt: string;
  readonly revokedAt?: string;
  presence: "present" | "absent";
};

export type SessionLinkEventKind =
  | "link.created"
  | "link.revoked"
  | "link.delegated"
  | "link.presence";

export type SessionLinkEvent = {
  readonly kind: SessionLinkEventKind;
  readonly linkId: string;
  readonly ts: string;
  readonly data?: Readonly<Record<string, unknown>>;
};

export type SessionLinkGrants = {
  readonly tap: readonly string[];
  readonly borrow: readonly string[];
  readonly delegate: readonly string[];
};

/** Grant ceilings per mode, from the 100x/05 security scopes. */
export const LINK_GRANT_CEILINGS: SessionLinkGrants = {
  tap: ["session:read"],
  borrow: ["session:read"],
  delegate: ["session:read", "session:write"],
};

const DEFAULT_GRANTS: SessionLinkGrants = {
  tap: ["session:read"],
  borrow: ["session:read"],
  delegate: ["session:write"],
};

export type SessionLinks = {
  grant(input: {
    mode: SessionLinkMode;
    parentSessionId: string;
    childSessionId?: string;
    grants?: readonly string[];
  }): SessionLink;
  revoke(id: string): boolean;
  allows(id: string, scope: string): boolean;
  get(id: string): SessionLink | undefined;
  listFor(parentSessionId: string): readonly SessionLink[];
  markDelegated(id: string, childSessionId: string): boolean;
  setPresence(id: string, present: boolean): boolean;
};

export function createSessionLinks(deps?: {
  readonly onEvent?: (event: SessionLinkEvent) => void;
  readonly now?: () => string;
  readonly createId?: () => string;
}): SessionLinks {
  const now = deps?.now ?? (() => new Date().toISOString());
  let counter = 0;
  const createId = deps?.createId ?? (() => `link-${++counter}`);
  const links = new Map<string, SessionLink>();

  const emit = (
    kind: SessionLinkEventKind,
    linkId: string,
    data?: Readonly<Record<string, unknown>>,
  ): void => {
    deps?.onEvent?.({
      kind,
      linkId,
      ts: now(),
      ...(data === undefined ? {} : { data }),
    });
  };

  const active = (link: SessionLink | undefined): SessionLink | undefined =>
    link !== undefined && link.revokedAt === undefined ? link : undefined;

  return {
    grant(input) {
      if (
        (input.mode === "tap" || input.mode === "borrow") &&
        (input.childSessionId === undefined || input.childSessionId === "")
      ) {
        throw new Error(`${input.mode} link requires a childSessionId`);
      }
      const ceiling = LINK_GRANT_CEILINGS[input.mode];
      const grants = input.grants ?? DEFAULT_GRANTS[input.mode];
      for (const grant of grants) {
        if (!ceiling.includes(grant)) {
          throw new Error(
            `grant "${grant}" exceeds the ${input.mode} ceiling [${ceiling.join(", ")}]`,
          );
        }
      }
      const link: SessionLink = {
        id: createId(),
        mode: input.mode,
        parentSessionId: input.parentSessionId,
        ...(input.childSessionId === undefined
          ? {}
          : { childSessionId: input.childSessionId }),
        grants: [...grants],
        createdAt: now(),
        presence: "absent",
      };
      links.set(link.id, link);
      emit("link.created", link.id, {
        mode: link.mode,
        parentSessionId: link.parentSessionId,
        grants: link.grants,
      });
      return link;
    },

    revoke(id) {
      const link = active(links.get(id));
      if (link === undefined) return false;
      (link as { revokedAt?: string }).revokedAt = now();
      emit("link.revoked", id);
      return true;
    },

    allows(id, scope) {
      const link = active(links.get(id));
      return link !== undefined && link.grants.includes(scope);
    },

    get(id) {
      return links.get(id);
    },

    listFor(parentSessionId) {
      return [...links.values()].filter(
        (link) =>
          link.parentSessionId === parentSessionId &&
          link.revokedAt === undefined,
      );
    },

    markDelegated(id, childSessionId) {
      const link = active(links.get(id));
      if (
        link === undefined ||
        link.mode !== "delegate" ||
        link.childSessionId !== undefined ||
        childSessionId === ""
      ) {
        return false;
      }
      (link as { childSessionId?: string }).childSessionId = childSessionId;
      emit("link.delegated", id, { childSessionId });
      return true;
    },

    setPresence(id, present) {
      const link = active(links.get(id));
      if (link === undefined) return false;
      const next = present ? "present" : "absent";
      if (link.presence === next) return true;
      link.presence = next;
      emit("link.presence", id, { present });
      return true;
    },
  };
}

/**
 * Tap read path: yields only events from the link's child session.
 * Unknown or revoked links, or links without session:read, yield nothing.
 * Revocation mid-stream ends iteration at the next event.
 */
export async function* tapSessionEvents(
  handler: Pick<SessionProtocol, "eventsFrom">,
  links: SessionLinks,
  linkId: string,
  lastSeq = 0,
): AsyncIterable<SessionEvent> {
  const link = links.get(linkId);
  if (link === undefined || link.childSessionId === undefined) return;
  if (!links.allows(linkId, "session:read")) return;
  const target = link.childSessionId;
  for await (const event of handler.eventsFrom(lastSeq)) {
    if (!links.allows(linkId, "session:read")) return;
    if (event.sessionId === target) yield event;
  }
}

/**
 * Borrow read path: projects the child session's world model under a
 * budget. Throws when the link is not an authorized borrow link;
 * returns undefined when the host has no world model for the child.
 */
export function queryBorrowedWorld(
  links: SessionLinks,
  linkId: string,
  deps: {
    readonly worldFor: (
      sessionId: string,
    ) => WorldModel | undefined;
    readonly project?: (input: ProjectionInput) => WorldProjection;
    readonly budgetTokens: number;
    readonly goal?: string;
  },
): WorldProjection | undefined {
  const link = links.get(linkId);
  if (
    link === undefined ||
    link.mode !== "borrow" ||
    link.childSessionId === undefined ||
    !links.allows(linkId, "session:read")
  ) {
    throw new Error(`link "${linkId}" does not allow borrow`);
  }
  const worldModel = deps.worldFor(link.childSessionId);
  if (worldModel === undefined) return undefined;
  return (deps.project ?? projectWorldModel)({
    worldModel,
    ...(deps.goal === undefined ? {} : { goal: deps.goal }),
    budgetTokens: deps.budgetTokens,
  });
}

/**
 * Delegate spawn path: fork the parent into a child session through the
 * handler, record the delegation on the link, then submit the work text
 * to the child. The link's parentSessionId is the claim provenance the
 * child results carry back (ledger enforcement lives in A6/A3).
 * Throws before any submit when the link cannot delegate or the fork
 * fails; a submit error response is returned, not thrown.
 */
export async function delegateToChild(
  handler: Pick<SessionProtocol, "dispatch">,
  links: SessionLinks,
  linkId: string,
  childSessionId: string,
  text: string,
): Promise<{
  readonly parentSessionId: string;
  readonly childSessionId: string;
  readonly response: SessionResponse;
}> {
  const link = links.get(linkId);
  if (link === undefined || link.revokedAt !== undefined) {
    throw new Error(`link "${linkId}" is not active`);
  }
  if (link.mode !== "delegate") {
    throw new Error(`link "${linkId}" is not a delegate link`);
  }
  if (link.childSessionId !== undefined) {
    throw new Error(`link "${linkId}" already has a child session`);
  }
  const forked = await handler.dispatch({
    jsonrpc: "2.0",
    method: "session.fork",
    params: { sessionId: link.parentSessionId, newSessionId: childSessionId },
    id: 1,
  });
  if (forked.error !== undefined) {
    throw new Error(`delegate fork failed: ${forked.error.message}`);
  }
  if (!links.markDelegated(linkId, childSessionId)) {
    throw new Error(`link "${linkId}" is not active`);
  }
  const response = await handler.dispatch({
    jsonrpc: "2.0",
    method: "turn.submit",
    params: { sessionId: childSessionId, text },
    id: 2,
  });
  return {
    parentSessionId: link.parentSessionId,
    childSessionId,
    response,
  };
}
