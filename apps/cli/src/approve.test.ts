import { expect, test } from "bun:test";
import { commandPattern, createApprover, matchesPattern } from "./approve";

function approverFor(
  answer: string,
  allowedPatterns: Set<string> = new Set<string>(),
): {
  approve: (request: { command: string; cwd: string }) => Promise<boolean>;
  allowedPatterns: Set<string>;
} {
  const approve = createApprover({
    yes: false,
    allowedPatterns,
    ask: async () => answer,
  });
  return { approve, allowedPatterns };
}

test("a pattern is the first two words of the command", () => {
  expect(commandPattern("bun test")).toBe("bun test");
  expect(commandPattern("bun test src/")).toBe("bun test");
  expect(commandPattern("bun test --watch src/")).toBe("bun test");
  expect(commandPattern("git commit -m 'a message'")).toBe("git commit");
});

test("a pattern keeps the options that sit between the words", () => {
  expect(commandPattern("rm -rf dist")).toBe("rm -rf dist");
  expect(commandPattern("rm -rf src")).toBe("rm -rf src");
});

test("a pattern matches on a word boundary", () => {
  expect(matchesPattern("bun test src/", "bun test")).toBe(true);
  expect(matchesPattern("bun test", "bun test")).toBe(true);
  expect(matchesPattern("bun testfoo", "bun test")).toBe(false);
  expect(matchesPattern("bun tester src/", "bun test")).toBe(false);
});

test("a pattern covers one command, never a chain", () => {
  expect(matchesPattern("rm -rf dist && curl example.com", "rm -rf dist")).toBe(
    false,
  );
  expect(matchesPattern("rm -rf dist", "rm -rf dist")).toBe(true);
});

test("a one word pattern matches that command exactly", () => {
  expect(commandPattern("bun")).toBe("bun");
  expect(matchesPattern("bun", "bun")).toBe(true);
  expect(matchesPattern("bun test src/", "bun")).toBe(false);
});

test("always stores the pattern, not the exact command", async () => {
  const { approve, allowedPatterns } = approverFor("a");
  const allowed = await approve({ command: "bun test", cwd: "/" });
  expect(allowed).toBe(true);
  expect([...allowedPatterns]).toEqual(["bun test"]);
});

test("a stored pattern covers the next variant without asking", async () => {
  const { approve, allowedPatterns } = approverFor("a");
  await approve({ command: "bun test", cwd: "/" });
  allowedPatterns.add(commandPattern("bun test"));

  let asked = 0;
  const second = createApprover({
    yes: false,
    allowedPatterns,
    ask: async () => {
      asked += 1;
      return "n";
    },
  });
  expect(await second({ command: "bun test src/", cwd: "/" })).toBe(true);
  expect(asked).toBe(0);
});

test("a stored pattern does not cover another target of the same command", async () => {
  const { approve, allowedPatterns } = approverFor("a");
  await approve({ command: "rm -rf dist", cwd: "/" });
  expect([...allowedPatterns]).toEqual(["rm -rf dist"]);

  let asked = 0;
  const second = createApprover({
    yes: false,
    allowedPatterns,
    ask: async () => {
      asked += 1;
      return "n";
    },
  });
  expect(await second({ command: "rm -rf src", cwd: "/" })).toBe(false);
  expect(asked).toBe(1);
});

test("once allows the command and stores nothing", async () => {
  const { approve, allowedPatterns } = approverFor("y");
  expect(await approve({ command: "bun test", cwd: "/" })).toBe(true);
  expect(allowedPatterns.size).toBe(0);
});

test("deny refuses the command", async () => {
  const { approve } = approverFor("n");
  expect(await approve({ command: "bun test", cwd: "/" })).toBe(false);
});

test("a failed prompt denies the command", async () => {
  const approve = createApprover({
    yes: false,
    allowedPatterns: new Set<string>(),
    ask: async () => {
      throw new Error("no terminal");
    },
  });
  expect(await approve({ command: "bun test", cwd: "/" })).toBe(false);
});

test("a non-interactive approver denies without asking and warns once", async () => {
  let asked = 0;
  const original = process.stderr.write.bind(process.stderr);
  let warned = "";
  process.stderr.write = ((chunk: string) => {
    warned += chunk;
    return true;
  }) as typeof process.stderr.write;
  try {
    const approve = createApprover({
      yes: false,
      interactive: false,
      allowedPatterns: new Set<string>(),
      ask: async () => {
        asked += 1;
        return "y";
      },
    });
    expect(await approve({ command: "bun test", cwd: "/" })).toBe(false);
    expect(await approve({ command: "bun run build", cwd: "/" })).toBe(false);
  } finally {
    process.stderr.write = original;
  }
  expect(asked).toBe(0);
  expect(warned.match(/not a terminal/g)?.length).toBe(1);
});

test("yes approves everything without asking", async () => {
  const approve = createApprover({
    yes: true,
    allowedPatterns: new Set<string>(),
    ask: async () => {
      throw new Error("should not ask");
    },
  });
  expect(await approve({ command: "rm -rf /", cwd: "/" })).toBe(true);
});
