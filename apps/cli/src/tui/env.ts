import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ThemeMode } from "@morse/ui/theme";

/**
 * The current git branch for a directory, or null outside a repository or
 * on a detached head. Walks up from `cwd` to the nearest `.git` entry and
 * reads its `HEAD` ref. A worktree `.git` file points at the real git dir.
 */
export function currentBranch(cwd: string): string | null {
  let dir = cwd;
  for (let depth = 0; depth < 32; depth += 1) {
    const entry = join(dir, ".git");
    if (existsSync(entry)) {
      let gitDir = entry;
      try {
        // A `.git` file in a worktree names the real git directory. A
        // directory throws here and is already the git directory.
        const text = readFileSync(entry, "utf8").trim();
        const pointed = /^gitdir:\s*(.+)$/m.exec(text)?.[1];
        if (pointed !== undefined) {
          gitDir = pointed.startsWith(".") ? join(dir, pointed) : pointed;
        }
      } catch {
        gitDir = entry;
      }
      try {
        const head = readFileSync(join(gitDir, "HEAD"), "utf8").trim();
        const ref = /^ref:\s*refs\/heads\/(.+)$/.exec(head)?.[1];
        if (ref !== undefined) return ref !== "" ? ref : "";
        // A bare commit hash is a detached head inside a repository.
        return /^[0-9a-f]{40,64}$/i.test(head) ? "" : null;
      } catch {
        return null;
      }
    }
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  return null;
}

/** The user's home directory, for shortening paths in the chrome. */
export function homeDirectory(): string | undefined {
  return process.env["USERPROFILE"] ?? process.env["HOME"];
}

/** `--theme` wins over `MORSE_THEME`, which wins over the terminal hint. */
export function themeFromEnv(): ThemeMode | "auto" {
  const value = process.env["MORSE_THEME"]?.trim().toLowerCase();
  if (value === "dark" || value === "light" || value === "auto") return value;
  return "auto";
}

function nonEmpty(value: string | undefined): boolean {
  return value !== undefined && value.trim() !== "";
}

type Env = Readonly<Record<string, string | undefined>>;

function override(env: Env, name: string): boolean | undefined {
  const value = env[name]?.trim().toLowerCase();
  if (value === "0" || value === "off" || value === "false") return false;
  if (value === "1" || value === "on" || value === "true") return true;
  return undefined;
}

const SYNC_TERMINALS: readonly string[] = [
  "iTerm.app",
  "WezTerm",
  "WarpTerminal",
  "ghostty",
  "contour",
  "vscode",
  "alacritty",
];

/**
 * Ink emits DEC 2026 markers on every interactive frame. Terminals that do not
 * implement the mode pay for those bytes without gaining atomic redraws.
 * `MORSE_SYNC_OUTPUT` overrides the probe when a terminal is misdetected.
 */
export function supportsSynchronizedOutput(env: Env = process.env): boolean {
  const forced = override(env, "MORSE_SYNC_OUTPUT");
  if (forced !== undefined) return forced;

  if (env["TMUX"] !== undefined && env["TMUX"] !== "") return false;

  const termProgram = env["TERM_PROGRAM"];
  if (termProgram !== undefined && SYNC_TERMINALS.includes(termProgram))
    return true;

  const term = env["TERM"];
  if (term?.includes("kitty") || nonEmpty(env["KITTY_WINDOW_ID"])) return true;
  if (term === "xterm-ghostty" || term?.startsWith("foot")) return true;
  if (term?.includes("alacritty") || nonEmpty(env["ZED_TERM"])) return true;
  if (nonEmpty(env["WT_SESSION"])) return true;

  const vte = env["VTE_VERSION"];
  if (vte !== undefined && Number.parseInt(vte, 10) >= 6800) return true;

  return false;
}

/** Kitty's keyboard protocol removes ambiguity from modified key events. */
export function supportsKittyKeyboard(env: Env = process.env): boolean {
  const forced = override(env, "MORSE_KITTY_KEYBOARD");
  if (forced !== undefined) return forced;
  const term = env["TERM"];
  return term !== undefined && term.includes("kitty");
}

const HYPERLINK_TERMINALS: readonly string[] = [
  "iTerm.app",
  "WezTerm",
  "ghostty",
  "contour",
  "vscode",
  "WarpTerminal",
];

/** OSC 8 turns the connect wizard's key help URLs into clickable links. */
export function supportsHyperlinks(env: Env = process.env): boolean {
  const forced = override(env, "MORSE_HYPERLINKS");
  if (forced !== undefined) return forced;
  if (env["TMUX"] !== undefined && env["TMUX"] !== "") return false;
  const termProgram = env["TERM_PROGRAM"];
  if (termProgram !== undefined && HYPERLINK_TERMINALS.includes(termProgram)) {
    return true;
  }
  const term = env["TERM"];
  if (term?.includes("kitty") || term === "xterm-ghostty") return true;
  return nonEmpty(env["WT_SESSION"]);
}

export function debugRenderEnabled(env: Env = process.env): boolean {
  return override(env, "MORSE_DEBUG_RENDER") === true;
}
