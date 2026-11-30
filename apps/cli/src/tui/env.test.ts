import { describe, expect, test } from "bun:test";
import {
  debugRenderEnabled,
  supportsHyperlinks,
  supportsKittyKeyboard,
  supportsSynchronizedOutput,
} from "./env";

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
