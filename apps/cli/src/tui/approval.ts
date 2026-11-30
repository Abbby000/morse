import type { ApprovalRequest } from "@morse/core";
import { commandPattern, matchesAny } from "../approve";

export type ApprovalPrompt = {
  readonly id: string;
  readonly request: ApprovalRequest;
};

export type ApprovalCoordinator = {
  request(
    request: ApprovalRequest,
    present: (prompt: ApprovalPrompt) => void,
  ): Promise<boolean>;
  resolve(id: string, allow: boolean, remember: boolean): void;
  dispose(): void;
};

export function createApprovalCoordinator(options: {
  readonly allowedPatterns: Set<string>;
  readonly makeId?: () => string;
}): ApprovalCoordinator {
  const pending = new Map<
    string,
    { readonly resolve: (allow: boolean) => void; readonly command: string }
  >();
  const makeId = options.makeId ?? (() => crypto.randomUUID());

  return {
    request(request, present) {
      if (matchesAny(request.command, options.allowedPatterns)) {
        return Promise.resolve(true);
      }
      return new Promise<boolean>((resolve) => {
        const id = makeId();
        pending.set(id, { resolve, command: request.command });
        present({ id, request });
      });
    },
    resolve(id, allow, remember) {
      const entry = pending.get(id);
      if (entry === undefined) return;
      if (remember && allow) {
        const pattern = commandPattern(entry.command);
        if (pattern !== "") options.allowedPatterns.add(pattern);
      }
      pending.delete(id);
      entry.resolve(allow);
    },
    dispose() {
      for (const entry of pending.values()) entry.resolve(false);
      pending.clear();
    },
  };
}
