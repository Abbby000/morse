import { describe, expect, test } from "bun:test";
import {
  callStatusGlyph,
  callStatusTone,
  callsTone,
  groupDetails,
  groupHeadline,
  groupToolCalls,
  groupTone,
  summarizeToolArgs,
  toolDetailLimit,
  toolDetailLines,
  toolHeading,
  toolRunHeadline,
  toolRunHeadlineParts,
  verbGroupHeader,
  verbGroupHeaderText,
  toolGroupKind,
  toolResultLines,
  type ToolCallView,
} from "./tools";
import { GLYPH } from "./theme/glyphs";

function call(
  name: string,
  overrides: Partial<ToolCallView> = {},
): ToolCallView {
  return {
    info: { name, args: { path: "a.ts" } },
    phase: "done",
    summary: "a.ts",
    ...overrides,
  };
}

describe("tool grouping", () => {
  test("tool names classify by intent", () => {
    expect(toolGroupKind("read")).toBe("read");
    expect(toolGroupKind("list")).toBe("list");
    expect(toolGroupKind("ls")).toBe("list");
    expect(toolGroupKind("search")).toBe("search");
    expect(toolGroupKind("grep")).toBe("search");
    expect(toolGroupKind("glob")).toBe("search");
    expect(toolGroupKind("edit")).toBe("edit");
    expect(toolGroupKind("write")).toBe("write");
    expect(toolGroupKind("create")).toBe("write");
    expect(toolGroupKind("bash")).toBe("execute");
    expect(toolGroupKind("teleport")).toBe("other");
  });

  test("consecutive calls of one intent collapse into one group", () => {
    const groups = groupToolCalls([
      call("read"),
      call("read"),
      call("search"),
      call("grep"),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.kind).toBe("read");
    expect(groups[0]?.calls).toHaveLength(2);
    expect(groups[1]?.kind).toBe("search");
    expect(groups[1]?.calls).toHaveLength(2);
  });

  test("a change of intent starts a new group and order survives", () => {
    const groups = groupToolCalls([
      call("read"),
      call("edit"),
      call("bash"),
      call("read"),
    ]);
    expect(groups.map((group) => group.kind)).toEqual([
      "read",
      "edit",
      "execute",
      "read",
    ]);
  });

  test("a group is running while any call in it is running", () => {
    const groups = groupToolCalls([
      call("read"),
      call("read", { phase: "running" }),
    ]);
    expect(groups[0]?.running).toBe(true);
    expect(groupHeadline(groups[0]!)).toBe("Reading 2 files");
  });

  test("headlines read as past tense once settled", () => {
    expect(groupHeadline(groupToolCalls([call("read")])[0]!)).toBe(
      "Read 1 file",
    );
    expect(
      groupHeadline(groupToolCalls([call("read"), call("read")])[0]!),
    ).toBe("Read 2 files");
    expect(groupHeadline(groupToolCalls([call("list")])[0]!)).toBe(
      "Listed 1 folder",
    );
    expect(
      groupHeadline(groupToolCalls([call("list"), call("list")])[0]!),
    ).toBe("Listed 2 folders");
    expect(groupHeadline(groupToolCalls([call("search")])[0]!)).toBe(
      "Searched 1 pattern",
    );
    expect(
      groupHeadline(groupToolCalls([call("grep"), call("glob")])[0]!),
    ).toBe("Searched 2 patterns");
    expect(groupHeadline(groupToolCalls([call("edit")])[0]!)).toBe(
      "Edited a.ts",
    );
    expect(groupHeadline(groupToolCalls([call("write")])[0]!)).toBe(
      "Wrote a.ts",
    );
    expect(
      groupHeadline(groupToolCalls([call("edit"), call("edit")])[0]!),
    ).toBe("Edited 2 files");
    expect(
      groupHeadline(groupToolCalls([call("write"), call("write")])[0]!),
    ).toBe("Wrote 2 files");
    expect(groupHeadline(groupToolCalls([call("bash")])[0]!)).toBe(
      "Ran a command",
    );
    expect(
      groupHeadline(groupToolCalls([call("bash"), call("bash")])[0]!),
    ).toBe("Ran 2 commands");
  });

  test("a long group headline clips with one ellipsis", () => {
    const longEdit = {
      info: { name: "edit", args: { path: `${"f".repeat(30)}.ts` } },
      summary: "long.ts",
    };
    const headline = groupHeadline(
      groupToolCalls([call("edit", longEdit)])[0]!,
      12,
    );
    expect(headline).toBe(`Edited ffff${GLYPH.ellipsis}`);
    expect(headline.split(GLYPH.ellipsis).length - 1).toBe(1);
  });

  test("a single edit or write names the file without its directories", () => {
    const nested = {
      info: { name: "edit", args: { path: "src/components/new.ts" } },
      summary: "src/components/new.ts",
    };
    expect(groupHeadline(groupToolCalls([call("edit", nested)])[0]!)).toBe(
      "Edited new.ts",
    );
    expect(
      groupHeadline(
        groupToolCalls([
          call("write", {
            info: { name: "write", args: { path: "C:\\repo\\next.ts" } },
            summary: "C:\\repo\\next.ts",
          }),
        ])[0]!,
      ),
    ).toBe("Wrote next.ts");
  });

  test("one run headline counts each intent it used", () => {
    const calls = [call("read"), call("list"), call("search"), call("bash")];
    expect(toolRunHeadline(calls)).toBe(
      "Read 1 file, Listed 1 folder, Searched 1 pattern, Ran a command",
    );
    expect(
      toolRunHeadline([...calls, call("search", { phase: "running" })]),
    ).toBe("Read 1 file, Listed 1 folder, Searching 2 patterns, Ran a command");
    expect(
      toolRunHeadline([call("read"), call("bash", { phase: "running" })]),
    ).toBe("Read 1 file, Running a command");
    expect(
      toolRunHeadline([
        call("read"),
        call("edit"),
        call("write"),
        call("bash"),
      ]),
    ).toBe("Read 1 file, Edited a.ts, Wrote a.ts, Ran a command");
  });

  test("headline parts split the verb from the thing it counts", () => {
    expect(
      toolRunHeadlineParts([call("read"), call("bash", { phase: "running" })]),
    ).toEqual([
      { verb: "Read", target: "1 file" },
      { verb: "Running", target: "a command" },
    ]);
    expect(toolRunHeadlineParts([call("read"), call("bash")])).toEqual([
      { verb: "Read", target: "1 file" },
      { verb: "Ran", target: "a command" },
    ]);
  });

  test("the grok verb header counts each bucket and flips all verbs when running", () => {
    expect(
      verbGroupHeaderText([call("read"), call("read"), call("list")]),
    ).toBe("Read 2 files, Listed 1 folder");
    expect(
      verbGroupHeaderText([
        call("read"),
        call("list"),
        call("search", { phase: "running" }),
      ]),
    ).toBe("Reading 1 file, Listing 1 folder, Searching 1 pattern");
    const failed = verbGroupHeader([
      call("read", { phase: "failed" }),
      call("read"),
    ]);
    expect(failed.failed).toBe(1);
    expect(
      verbGroupHeaderText([call("read", { phase: "failed" }), call("read")]),
    ).toBe("Read 2 files · 1 failed");
  });

  test("a run tone follows its worst call", () => {
    expect(callsTone([call("read")])).toBe("text");
    expect(callsTone([call("read", { phase: "running" })])).toBe("accent");
    expect(callsTone([call("read"), call("bash", { phase: "denied" })])).toBe(
      "danger",
    );
  });

  test("status glyphs follow the phase", () => {
    expect(callStatusGlyph(call("read", { phase: "running" }))).toBe(
      GLYPH.active,
    );
    expect(callStatusGlyph(call("read", { phase: "done" }))).toBe(GLYPH.done);
    expect(callStatusGlyph(call("read", { phase: "failed" }))).toBe(
      GLYPH.failed,
    );
    expect(callStatusTone(call("read", { phase: "failed" }))).toBe("danger");
    expect(groupTone(groupToolCalls([call("read")])[0]!)).toBe("text");
    expect(
      groupTone(groupToolCalls([call("read", { phase: "failed" })])[0]!),
    ).toBe("danger");
  });
});

describe("tool summaries", () => {
  test("a command is the summary for a shell call", () => {
    expect(summarizeToolArgs("bash", { command: "bun test" })).toBe("bun test");
  });

  test("a path is the summary for a file call", () => {
    expect(summarizeToolArgs("read", { path: "src/a.ts" })).toBe("src/a.ts");
    expect(summarizeToolArgs("list", {})).toBe(".");
  });

  test("a write summary joins every file path", () => {
    expect(
      summarizeToolArgs("write", {
        files: [{ path: "a.ts" }, { path: "b.ts" }],
      }),
    ).toBe("a.ts, b.ts");
  });

  test("an empty argument object summarizes to nothing", () => {
    expect(summarizeToolArgs("teleport", {})).toBe("");
  });

  test("read results summarize to a line count", () => {
    expect(toolResultLines("read", { ok: true, output: "a\nb\n" })).toEqual([
      "2 lines",
    ]);
  });

  test("a failure keeps its message", () => {
    expect(
      toolResultLines("read", { ok: false, error: "no such file" }),
    ).toEqual(["no such file"]);
  });
});

describe("tool detail", () => {
  test("a successful read adds no noise", () => {
    expect(
      toolDetailLines(call("read", { result: { ok: true, output: "a\nb" } })),
    ).toEqual([]);
  });

  test("a failure keeps its error in the danger tone", () => {
    expect(
      toolDetailLines(
        call("read", {
          phase: "failed",
          result: { ok: false, error: "no such file\ncheck the path" },
        }),
      ),
    ).toEqual([
      { text: "no such file", tone: "danger" },
      { text: "check the path", tone: "danger" },
    ]);
  });

  test("a denied call says so without inventing output", () => {
    expect(toolDetailLines(call("bash", { phase: "denied" }))).toEqual([
      { text: "denied by you", tone: "warning" },
    ]);
  });

  test("a shell call shows up to three output lines", () => {
    expect(
      toolDetailLines(
        call("bash", {
          result: { ok: true, output: "one\ntwo\nthree\nfour" },
        }),
      ),
    ).toEqual([
      { text: "one", tone: "muted" },
      { text: "two", tone: "muted" },
      { text: "three", tone: "muted" },
    ]);
  });

  test("a non-zero exit code is painted as a failure", () => {
    expect(
      toolDetailLines(
        call("bash", {
          result: { ok: true, output: "boom\nexit code: 1" },
        }),
      ).at(-1),
    ).toEqual({ text: "exit code: 1", tone: "danger" });
  });

  test("a write shows up to five content lines", () => {
    expect(
      toolDetailLines({
        ...call("write", {
          result: { ok: true, output: "wrote 1 file: a.md" },
        }),
        info: {
          name: "write",
          args: { files: [{ path: "a.md", content: "1\n2\n3\n4\n5\n6" }] },
        },
      }),
    ).toEqual([
      { text: "1", tone: "muted" },
      { text: "2", tone: "muted" },
      { text: "3", tone: "muted" },
      { text: "4", tone: "muted" },
      { text: "5", tone: "muted" },
    ]);
  });

  test("a group spends one shared detail budget and reports the rest", () => {
    const group = groupToolCalls([
      call("bash", { result: { ok: true, output: "a\nb\nc\nd" } }),
      call("bash", { result: { ok: true, output: "e\nf\ng\nh" } }),
    ])[0]!;
    const { details, hidden } = groupDetails(group, { perCall: 3, total: 3 });
    expect(details.flatMap((detail) => detail.lines)).toHaveLength(3);
    expect(hidden).toBe(3);
  });
});

describe("call headings", () => {
  test("execute names the command and reads loud", () => {
    expect(
      toolHeading(
        call("bash", {
          info: { name: "bash", args: { command: "git status" } },
        }),
      ),
    ).toEqual({ text: "ran git status", muted: false });
  });

  test("a running execute reads in the present tense", () => {
    expect(
      toolHeading(
        call("bash", {
          info: { name: "bash", args: { command: "git status" } },
          phase: "running",
        }),
      ),
    ).toEqual({ text: "running git status", muted: false });
  });

  test("a running read reads present tense and stays quiet", () => {
    expect(
      toolHeading(
        call("read", {
          info: { name: "read", args: { path: "a.ts" } },
          phase: "running",
        }),
      ),
    ).toEqual({ text: "reading a.ts", muted: true });
  });

  test("read names the path and reads quiet", () => {
    expect(
      toolHeading(
        call("read", { info: { name: "read", args: { path: "a.ts" } } }),
      ),
    ).toEqual({ text: "read a.ts", muted: true });
  });

  test("write names the first file path", () => {
    expect(
      toolHeading(
        call("write", {
          info: {
            name: "write",
            args: { files: [{ path: "docs.md", content: "x" }] },
          },
        }),
      ),
    ).toEqual({ text: "write docs.md", muted: false });
  });

  test("search names the pattern without lowercasing it", () => {
    expect(
      toolHeading(
        call("search", { info: { name: "search", args: { pattern: "TODO" } } }),
      ),
    ).toEqual({ text: "search TODO", muted: false });
  });

  test("an unknown tool names itself and its summary", () => {
    expect(toolHeading(call("mystery", { summary: "did a thing" }))).toEqual({
      text: "mystery did a thing",
      muted: false,
    });
  });

  test("detail limits follow the tool", () => {
    expect(toolDetailLimit("bash")).toBe(3);
    expect(toolDetailLimit("search")).toBe(2);
    expect(toolDetailLimit("write")).toBe(5);
    expect(toolDetailLimit("read")).toBe(2);
  });
});
