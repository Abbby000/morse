import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  currentBranch,
  debugRenderEnabled,
  supportsHyperlinks,
  supportsKittyKeyboard,
  supportsSynchronizedOutput,
} from "./env";

describe("currentBranch", () => {
  function repo(head: string): { root: string; sub: string } {
    const root = mkdtempSync(join(tmpdir(), "morse-branch-"));
    mkdirSync(join(root, ".git"));
    writeFileSync(join(root, ".git", "HEAD"), head, "utf8");
    const sub = join(root, "a", "b");
    mkdirSync(sub, { recursive: true });
    return { root, sub };
  }

  test("reads the ref from a nested directory", () => {
    const { root, sub } = repo("ref: refs/heads/feat/x\n");
    try {
      expect(currentBranch(sub)).toBe("feat/x");
      expect(currentBranch(root)).toBe("feat/x");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a bare hash is a detached head", () => {
    const { root, sub } = repo("a".repeat(40) + "\n");
    try {
      expect(currentBranch(sub)).toBe("");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("no repository means no branch", () => {
    const root = mkdtempSync(join(tmpdir(), "morse-nogit-"));
    try {
      expect(currentBranch(root)).toBeNull();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("supportsSynchronizedOutput", () => {
  test("enables the known terminal programs", () => {
    for (const terminal of ["iTerm.app", "WezTerm", "ghostty", "vscode"]) {
      expect(supportsSynchronizedOutput({ TERM_PROGRAM: terminal })).toBe(true);
    }
  });

  test("enables kitty through its term hint", () => {
    expect(supportsSynchronizedOutput({ TERM: "xterm-kitty" })).toBe(true);
  });

  test("disables output inside tmux", () => {
    expect(
      supportsSynchronizedOutput({
        TERM_PROGRAM: "WezTerm",
        TMUX: "/tmp/tmux",
      }),
    ).toBe(false);
  });

  test("defaults to off for an unknown terminal", () => {
    expect(supportsSynchronizedOutput({ TERM: "dumb" })).toBe(false);
  });

  test("honors the explicit override ahead of the probe", () => {
    expect(
      supportsSynchronizedOutput({ TERM: "dumb", MORSE_SYNC_OUTPUT: "1" }),
    ).toBe(true);
    expect(
      supportsSynchronizedOutput({
        TERM_PROGRAM: "WezTerm",
        MORSE_SYNC_OUTPUT: "off",
      }),
    ).toBe(false);
  });
});

describe("supportsKittyKeyboard", () => {
  test("enables kitty and honors an override", () => {
    expect(supportsKittyKeyboard({ TERM: "xterm-kitty" })).toBe(true);
    expect(supportsKittyKeyboard({ TERM: "dumb" })).toBe(false);
    expect(
      supportsKittyKeyboard({ TERM: "dumb", MORSE_KITTY_KEYBOARD: "on" }),
    ).toBe(true);
    expect(
      supportsKittyKeyboard({ TERM: "xterm-kitty", MORSE_KITTY_KEYBOARD: "0" }),
    ).toBe(false);
  });
});

describe("supportsHyperlinks", () => {
  test("enables known terminals and disables tmux", () => {
    expect(supportsHyperlinks({ TERM_PROGRAM: "WezTerm" })).toBe(true);
    expect(supportsHyperlinks({ TERM: "xterm-kitty" })).toBe(true);
    expect(
      supportsHyperlinks({ TERM_PROGRAM: "WezTerm", TMUX: "/tmp/tmux" }),
    ).toBe(false);
  });

  test("falls back to plain text on an unknown terminal", () => {
    expect(supportsHyperlinks({ TERM: "dumb" })).toBe(false);
    expect(supportsHyperlinks({ TERM: "dumb", MORSE_HYPERLINKS: "1" })).toBe(
      true,
    );
  });
});

describe("debugRenderEnabled", () => {
  test("is opt-in", () => {
    expect(debugRenderEnabled({})).toBe(false);
    expect(debugRenderEnabled({ MORSE_DEBUG_RENDER: "1" })).toBe(true);
  });
});
