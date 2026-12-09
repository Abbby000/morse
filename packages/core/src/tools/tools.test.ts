import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  rm,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ShellKind } from "@morse/core";
import {
  nodeFileSystem,
  resolveShell,
  spawnCommandRunner,
} from "@morse/adapters-local";
import { absolutePath } from "../agent/types";
import { z } from "zod";
import { MorseError } from "../agent/errors";
import {
  createToolRegistry,
  defineTool,
  runTool,
  runToolIn,
  TOOLS,
  toolDefinitions,
  toolNames,
} from "./index";
import { resolveInside } from "./paths";
import type { ToolContext } from "../agent/types";

let root = "";
let loopPath = "";
let outsidePath = "";
const SHELL: ShellKind = resolveShell();
const ECHO_CMD =
  SHELL === "git-bash"
    ? 'printf "morse-tools-ok"'
    : 'Write-Output "morse-tools-ok"';
const EXIT3_CMD = SHELL === "git-bash" ? "exit 3" : "exit 3";

function context(shell: ShellKind = SHELL): ToolContext {
  return {
    cwd: absolutePath(root),
    shell,
    signal: new AbortController().signal,
    approve: async () => true,
    fs: nodeFileSystem(),
    runner: spawnCommandRunner(),
  };
}

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "morse-tools-"));
});

afterAll(async () => {
  if (loopPath !== "" && existsSync(loopPath)) {
    await unlink(loopPath).catch(() => undefined);
  }
  if (root !== "") await rm(root, { recursive: true, force: true });
  if (outsidePath !== "")
    await rm(outsidePath, { recursive: true, force: true });
});

describe("read", () => {
  test("returns numbered lines", async () => {
    await writeFile(join(root, "lines.txt"), "alpha\nbeta\ngamma\n", "utf8");

    const result = await runTool("read", { path: "lines.txt" }, context());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output).toBe("    1| alpha\n    2| beta\n    3| gamma");
  });

  test("keeps CRLF verbatim in the output", async () => {
    await writeFile(join(root, "crlf.txt"), "alpha\r\nbeta\r\n", "utf8");

    const result = await runTool("read", { path: "crlf.txt" }, context());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output).toBe("    1| alpha\r\n    2| beta\r");
  });

  test("refuses a binary file", async () => {
    await writeFile(
      join(root, "blob.bin"),
      Buffer.from([0x41, 0x00, 0x42, 0x43]),
    );

    const result = await runTool("read", { path: "blob.bin" }, context());

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("binary");
  });

  test("reports a missing file as a result, not an exception", async () => {
    const result = await runTool("read", { path: "nope.txt" }, context());

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("no such file");
  });

  test("pages with offset and limit", async () => {
    await writeFile(join(root, "page.txt"), "a\nb\nc\nd\ne\n", "utf8");

    const result = await runTool(
      "read",
      { path: "page.txt", offset: 2, limit: 2 },
      context(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output).toBe("    2| b\n    3| c\n[showing lines 2-3 of 5]");
  });
});

describe("edit", () => {
  test("replaces exactly one occurrence and preserves CRLF", async () => {
    const target = join(root, "crlf-edit.txt");
    await writeFile(
      target,
      "one\r\nTARGET\r\ntwo\r\nkeep\r\nkeep\r\nthree\r\n",
      "utf8",
    );

    const result = await runTool(
      "edit",
      {
        path: "crlf-edit.txt",
        edits: [{ oldString: "TARGET", newString: "REPLACED" }],
      },
      context(),
    );

    expect(result.ok).toBe(true);
    const content = await Bun.file(target).text();
    expect(content).toBe("one\r\nREPLACED\r\ntwo\r\nkeep\r\nkeep\r\nthree\r\n");
    expect((content.match(/\r\n/g) ?? []).length).toBe(6);
    expect(content.includes("\n\n")).toBe(false);
  });

  test("reports zero matches as an error", async () => {
    await writeFile(join(root, "no-match.txt"), "alpha\nbeta\n", "utf8");

    const result = await runTool(
      "edit",
      {
        path: "no-match.txt",
        edits: [{ oldString: "gamma", newString: "delta" }],
      },
      context(),
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("not found");
  });

  test("refuses an ambiguous match unless replaceAll is set", async () => {
    await writeFile(join(root, "twice.txt"), "dup\ndup\n", "utf8");

    const ambiguous = await runTool(
      "edit",
      {
        path: "twice.txt",
        edits: [{ oldString: "dup", newString: "x" }],
      },
      context(),
    );
    expect(ambiguous.ok).toBe(false);
    if (!ambiguous.ok) expect(ambiguous.error).toContain("matched 2 times");

    const all = await runTool(
      "edit",
      {
        path: "twice.txt",
        edits: [{ oldString: "dup", newString: "x", replaceAll: true }],
      },
      context(),
    );
    expect(all.ok).toBe(true);
    expect(await Bun.file(join(root, "twice.txt")).text()).toBe("x\nx\n");
  });

  test("keeps a byte-order mark in place", async () => {
    const target = join(root, "bom.txt");
    const bom = Buffer.from([0xef, 0xbb, 0xbf]);
    await writeFile(
      target,
      Buffer.concat([bom, Buffer.from("hello\r\nworld\r\n", "utf8")]),
    );

    const result = await runTool(
      "edit",
      {
        path: "bom.txt",
        edits: [{ oldString: "world", newString: "WORLD" }],
      },
      context(),
    );

    expect(result.ok).toBe(true);
    const bytes = Buffer.from(await Bun.file(target).arrayBuffer());
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(bytes.subarray(3).toString("utf8")).toBe("hello\r\nWORLD\r\n");
  });

  test("applies several edits in one call", async () => {
    const target = join(root, "multi.txt");
    await writeFile(target, "one\ntwo\nthree\n", "utf8");

    const result = await runTool(
      "edit",
      {
        path: "multi.txt",
        edits: [
          { oldString: "one", newString: "1" },
          { oldString: "two", newString: "2" },
          { oldString: "three", newString: "3" },
        ],
      },
      context(),
    );

    expect(result.ok).toBe(true);
    expect(await Bun.file(target).text()).toBe("1\n2\n3\n");
  });

  test("matches a later edit against the result of an earlier one", async () => {
    const target = join(root, "chain.txt");
    await writeFile(target, "alpha\n", "utf8");

    const result = await runTool(
      "edit",
      {
        path: "chain.txt",
        edits: [
          { oldString: "alpha", newString: "beta" },
          { oldString: "beta", newString: "gamma" },
        ],
      },
      context(),
    );

    expect(result.ok).toBe(true);
    expect(await Bun.file(target).text()).toBe("gamma\n");
  });

  test("leaves the file unchanged when one edit fails", async () => {
    const target = join(root, "atomic.txt");
    await writeFile(target, "keep\nchange\n", "utf8");

    const result = await runTool(
      "edit",
      {
        path: "atomic.txt",
        edits: [
          { oldString: "change", newString: "changed" },
          { oldString: "missing", newString: "x" },
        ],
      },
      context(),
    );

    expect(result.ok).toBe(false);
    expect(await Bun.file(target).text()).toBe("keep\nchange\n");
  });
});

describe("write", () => {
  test("creates a new file", async () => {
    const target = join(root, "new.txt");
    const result = await runTool(
      "write",
      { files: [{ path: "new.txt", content: "hello\n" }] },
      context(),
    );

    expect(result.ok).toBe(true);
    expect(await Bun.file(target).text()).toBe("hello\n");
  });

  test("overwrites a file and preserves CRLF", async () => {
    const target = join(root, "crlf-write.txt");
    await writeFile(target, "old\r\ncontent\r\n", "utf8");

    const result = await runTool(
      "write",
      { files: [{ path: "crlf-write.txt", content: "new\ncontent\n" }] },
      context(),
    );

    expect(result.ok).toBe(true);
    const content = await Bun.file(target).text();
    expect(content).toBe("new\r\ncontent\r\n");
    expect((content.match(/\r\n/g) ?? []).length).toBe(2);
  });

  test("writes several files in one call", async () => {
    const result = await runTool(
      "write",
      {
        files: [
          { path: "a.txt", content: "a\n" },
          { path: "b.txt", content: "b\n" },
        ],
      },
      context(),
    );

    expect(result.ok).toBe(true);
    expect(await Bun.file(join(root, "a.txt")).text()).toBe("a\n");
    expect(await Bun.file(join(root, "b.txt")).text()).toBe("b\n");
  });

  test("refuses to overwrite a binary file", async () => {
    const target = join(root, "blob-write.bin");
    await writeFile(target, Buffer.from([0, 1, 2, 3]));

    const result = await runTool(
      "write",
      { files: [{ path: "blob-write.bin", content: "text\n" }] },
      context(),
    );

    expect(result.ok).toBe(false);
  });
});

test("createToolRegistry rejects duplicate tool names", () => {
  const duplicate = { ...TOOLS[0]!, name: TOOLS[0]!.name };
  expect(() => createToolRegistry([...TOOLS, duplicate])).toThrow(
    `duplicate tool name "${TOOLS[0]!.name}"`,
  );
});

describe("path containment", () => {
  test("rejects an empty path", async () => {
    const result = await resolveInside(root, "");

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("must not be empty");
    expect(result.error).toContain(root);
  });

  test("rejects a path with a NUL byte", async () => {
    const result = await resolveInside(root, "file\0.txt");

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("NUL byte");
  });

  test("rejects a .. escape", async () => {
    const result = await runTool("read", { path: "../secret.txt" }, context());

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("outside the working directory");
    expect(result.error).toContain(root);
  });

  test("rejects an absolute path outside the working directory", async () => {
    outsidePath = await mkdtemp(join(tmpdir(), "morse-outside-"));
    const secret = join(outsidePath, "secret.txt");
    await writeFile(secret, "secret\n", "utf8");

    const result = await runTool("read", { path: secret }, context());

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("outside the working directory");
    expect(result.error).toContain(root);
  });

  test("allows an absolute path inside the working directory", async () => {
    const target = join(root, "absolute-inside.txt");
    await writeFile(target, "inside\n", "utf8");

    const result = await runTool("read", { path: target }, context());

    expect(result.ok).toBe(true);
  });

  test("allows a new file inside the working directory", async () => {
    const relative = await runTool(
      "write",
      { files: [{ path: "new-inside.txt", content: "ok\n" }] },
      context(),
    );
    expect(relative.ok).toBe(true);

    const absolute = join(root, "new-absolute-inside.txt");
    const result = await runTool(
      "write",
      { files: [{ path: absolute, content: "ok\n" }] },
      context(),
    );
    expect(result.ok).toBe(true);
    expect(existsSync(absolute)).toBe(true);
  });

  test("rejects a symlink or junction that points outside", async () => {
    outsidePath = await mkdtemp(join(tmpdir(), "morse-outside-link-"));
    await writeFile(join(outsidePath, "secret.txt"), "secret\n", "utf8");
    const link = join(root, "escape");
    try {
      await symlink(
        outsidePath,
        link,
        process.platform === "win32" ? "junction" : "dir",
      );
    } catch {
      return;
    }

    const throughLink = await runTool(
      "read",
      { path: "escape/secret.txt" },
      context(),
    );
    expect(throughLink.ok).toBe(false);
    if (!throughLink.ok)
      expect(throughLink.error).toContain("outside the working directory");

    const throughNewFile = await runTool(
      "write",
      { files: [{ path: "escape/new.txt", content: "x\n" }] },
      context(),
    );
    expect(throughNewFile.ok).toBe(false);
    expect(existsSync(join(outsidePath, "new.txt"))).toBe(false);
  });

  test("compares paths case-insensitively on win32", async () => {
    if (process.platform !== "win32") return;
    const target = join(root, "case-inside.txt");
    await writeFile(target, "case\n", "utf8");

    const result = await runTool(
      "read",
      { path: target.toUpperCase() },
      context(),
    );

    expect(result.ok).toBe(true);
  });
});

describe("bash", () => {
  test("runs a command and reports exit code 0", async () => {
    const result = await runTool("bash", { command: ECHO_CMD }, context());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output).toContain("morse-tools-ok");
    expect(result.output).toContain("exit code: 0");
  });

  test("reports a non-zero exit code", async () => {
    const result = await runTool("bash", { command: EXIT3_CMD }, context());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output).toContain("exit code: 3");
  });

  test("runs a git-bash command from its absolute path", async () => {
    if (SHELL !== "git-bash") return;

    const result = await runTool(
      "bash",
      { command: "printf 'morse-git-bash-ok'" },
      context("git-bash"),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output).toContain("morse-git-bash-ok");
    expect(result.output).toContain("exit code: 0");
  });

  test("caps the output at 100000 characters", async () => {
    const command =
      SHELL === "git-bash"
        ? "head -c 120000 /dev/zero | tr '\\0' x"
        : "[Console]::Out.Write('x' * 120000)";
    const result = await runTool("bash", { command }, context());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output).toContain("[output truncated at 100000 characters]");
    expect(result.output.length).toBeLessThan(100000 + 200);
    expect(result.output).toContain("exit code: 0");
  });

  test("kills the child and reports cancellation when aborted", async () => {
    const controller = new AbortController();
    const ctx: ToolContext = {
      cwd: absolutePath(root),
      shell: SHELL,
      signal: controller.signal,
      approve: async () => true,
      fs: nodeFileSystem(),
      runner: spawnCommandRunner(),
    };
    const started = Date.now();
    setTimeout(() => controller.abort(), 250);
    const command =
      SHELL === "git-bash" ? "sleep 30" : "Start-Sleep -Seconds 30";

    await expect(runTool("bash", { command }, ctx)).rejects.toMatchObject({
      name: "MorseError",
      kind: "cancelled",
    });
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  test("a denied command never runs", async () => {
    let asked = 0;
    const ctx = context("powershell");
    ctx.approve = async () => {
      asked += 1;
      return false;
    };

    const result = await runTool("bash", { command: "bun run build" }, ctx);
    expect(asked).toBe(1);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("denied");
  });

  test("a read-only command runs without asking", async () => {
    let asked = 0;
    const ctx = context();
    ctx.approve = async () => {
      asked += 1;
      return true;
    };

    const result = await runTool("bash", { command: "echo hello" }, ctx);
    expect(asked).toBe(0);
    expect(result.ok).toBe(true);
  });
});

describe("list", () => {
  test("does not follow a junction or symlink", async () => {
    const base = join(root, "list-case");
    await mkdir(join(base, "sub"), { recursive: true });
    await writeFile(join(base, "a.txt"), "a\n", "utf8");
    await writeFile(join(base, "sub", "b.txt"), "b\n", "utf8");

    // A junction that points at its own parent: following it would never end.
    const selfLoop = join(base, "loop");
    loopPath = selfLoop;
    await symlink(
      base,
      selfLoop,
      process.platform === "win32" ? "junction" : "dir",
    );

    const result = await runTool("list", { path: "list-case" }, context());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output).toContain("loop@");
    expect(result.output).not.toContain("loop/");
    expect((result.output.match(/b\.txt/g) ?? []).length).toBe(1);
    expect(result.output).toBe("sub/\n  b.txt\na.txt\nloop@");
  });
});

describe("search", () => {
  test("content mode finds literal matches with line numbers", async () => {
    await writeFile(join(root, "search-a.ts"), "const alpha = 1;\n", "utf8");
    await writeFile(join(root, "search-b.ts"), "no match\n", "utf8");

    const result = await runTool(
      "search",
      { mode: "content", pattern: "alpha" },
      context(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output).toContain("search-a.ts:1: const alpha = 1;");
    expect(result.output).not.toContain("search-b.ts");
  });

  test("files mode matches a glob under the working directory", async () => {
    await mkdir(join(root, "search-src"));
    await writeFile(join(root, "search-src", "nested.ts"), "", "utf8");

    const result = await runTool(
      "search",
      { mode: "files", pattern: "*.ts" },
      context(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output).toContain("search-a.ts");
    expect(result.output).toContain("search-src/nested.ts");
  });

  test("a result limit marks the cut", async () => {
    await writeFile(join(root, "search-limit.txt"), "x\nx\nx\n", "utf8");

    const result = await runTool(
      "search",
      { mode: "content", pattern: "x", limit: 2 },
      context(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output).toContain("[search truncated at 2 results]");
  });
});

describe("registry", () => {
  test("surfaces an unavailable capability as a named result", async () => {
    const tool = defineTool({
      name: "needs_network",
      description: "needs a capability that is not wired",
      schema: z.object({}),
      execute: async () => {
        throw new MorseError("unavailable", "network is not available");
      },
    });

    const result = await runToolIn([tool], "needs_network", {}, context());
    expect(result).toEqual({
      ok: false,
      unavailable: "unavailable",
      error: "network is not available",
    });
  });

  test("the tool list drives both the registry and the wire payload", () => {
    expect(toolNames()).toEqual([
      "read",
      "edit",
      "write",
      "search",
      "list",
      "bash",
      "expand",
    ]);
    expect(TOOLS.length).toBe(7);

    const definitions = toolDefinitions();
    expect(definitions.map((definition) => definition.name)).toEqual(
      toolNames(),
    );
    for (const definition of definitions) {
      expect(definition.type).toBe("function");
      expect(definition.description.length).toBeGreaterThan(0);
      expect(definition.parameters).toBeTruthy();
      expect(
        "type" in definition.parameters || "oneOf" in definition.parameters,
      ).toBe(true);
    }
  });

  test("a bad argument is a correctable result, not an exception", async () => {
    const result = await runTool("read", { path: 42 }, context());

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("read");
    expect(result.error).toContain("path");
  });

  test("an unknown tool is a result, not an exception", async () => {
    const result = await runTool("nope", {}, context());

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("unknown tool");
  });
});
