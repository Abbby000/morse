import type { ApprovalRequest } from "@morse/core";

export type Approver = (request: ApprovalRequest) => Promise<boolean>;

export function createApprover(options: {
  yes: boolean;
  allowed: Set<string>;
  ask: (prompt: string) => Promise<string>;
}): Approver {
  return async (request) => {
    if (options.yes) return true;
    if (options.allowed.has(request.command)) return true;

    let answer: string;
    try {
      answer = (
        await options.ask(
          `\nThe agent wants to run:\n  ${request.command}\nin ${request.cwd}\nAllow? [y] once  [a] always this session  [n] deny `,
        )
      ).trim();
    } catch {
      return false;
    }
    answer = answer.toLowerCase();

    if (answer === "a") {
      options.allowed.add(request.command);
      return true;
    }
    return answer === "y" || answer === "yes";
  };
}
