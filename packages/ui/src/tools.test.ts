import { describe, expect, test } from "bun:test";
import {
  callStatusGlyph,
  callStatusTone,
  groupDetails,
  groupHeadline,
  groupMarker,
  groupToolCalls,
  groupTone,
  summarizeToolArgs,
  toolDetailLines,
  toolGroupKind,
  toolResultLines,
  type ToolCallView,
} from "./tools";
import { GLYPH } from "./glyphs";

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
    expect(toolGroupKind("read")).toBe("explore");
    expect(toolGroupKind("list")).toBe("explore");
    expect(toolGroupKind("edit")).toBe("modify");
    expect(toolGroupKind("write")).toBe("modify");
    expect(toolGroupKind("bash")).toBe("execute");
    expect(toolGroupKind("teleport")).toBe("other");
  });

  test("consecutive calls of one intent collapse into one group", () => {
    const groups = groupToolCalls([call("read"), call("read"), call("list")]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.kind).toBe("explore");
    expect(groups[0]?.calls).toHaveLength(3);
  });

  test("a change of intent starts a new group and order survives", () => {
    const groups = groupToolCalls([
      call("read"),
      call("edit"),
      call("bash"),
      call("read"),
    ]);
    expect(groups.map((group) => group.kind)).toEqual([
      "explore",
      "modify",
      "execute",
      "explore",
    ]);
  });

  test("a group is running while any call in it is running", () => {
    const groups = groupToolCalls([
      call("read"),
      call("read", { phase: "running" }),
    ]);
    expect(groups[0]?.running).toBe(true);
    expect(groupHeadline(groups[0]!)).toBe("Exploring 2 files");
  });

  test("headlines read as past tense once settled", () => {
    expect(groupHeadline(groupToolCalls([call("read")])[0]!)).toBe(
      "Explored 1 file",
    );
    expect(
      groupHeadline(groupToolCalls([call("read"), call("list")])[0]!),
    ).toBe("Explored 2 files");
    expect(
      groupHeadline(groupToolCalls([call("bash"), call("bash")])[0]!),
    ).toBe("Ran 2 commands");
  });

  test("markers and status glyphs follow the phase", () => {
    expect(groupMarker()).toBe(GLYPH.tool);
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

  test("a shell call shows the tail of its output", () => {
    expect(
      toolDetailLines(
        call("bash", {
          result: { ok: true, output: "one\ntwo\nthree" },
        }),
      ),
    ).toEqual([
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

  test("a write with no message counts its files", () => {
    expect(
      toolDetailLines({
        ...call("write", { result: { ok: true, output: "" } }),
        info: { name: "write", args: { files: [{}, {}] } },
      }),
    ).toEqual([{ text: "wrote 2 files", tone: "muted" }]);
  });

  test("a group spends one shared detail budget and reports the rest", () => {
    const group = groupToolCalls([
      call("bash", { result: { ok: true, output: "a\nb\nc\nd" } }),
      call("bash", { result: { ok: true, output: "e\nf\ng\nh" } }),
    ])[0]!;
    const { details, hidden } = groupDetails(group, { perCall: 2, total: 3 });
    expect(details.flatMap((detail) => detail.lines)).toHaveLength(3);
    expect(hidden).toBe(1);
  });
});
