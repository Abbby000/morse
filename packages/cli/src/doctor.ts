/**
 * `morse --doctor`: one command that says whether everything is in place.
 *
 * Nothing in here prints a secret. The access token is only ever measured
 * (present, expired, how long left), never shown, and the account id is never
 * read at all. The refresh token is only ever counted.
 *
 * Every check stands on its own. A check that cannot reach the network fails
 * that check and the command keeps going, so one broken endpoint never hides
 * the state of the rest of the machine.
 *
 * The font check reads the same tables as `scripts/check-font.ts`, because a
 * missing glyph renders as a tofu box and quietly ruins the layout.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { listModels, type ModelSummary } from "@morse/core";

export type CheckStatus = "pass" | "fail" | "warn";

export type Check = {
  name: string;
  status: CheckStatus;
  detail: string;
  /** A failed required check makes the command exit non-zero. */
  required: boolean;
  /** Extra lines under the check, one per model or per missing glyph. */
  lines?: readonly string[];
};

export type DoctorReport = {
  checks: readonly Check[];
};

/** The part of the Codex auth file the doctor looks at. */
export type AuthFile = {
  tokens?: {
    access_token?: unknown;
    refresh_token?: unknown;
  };
};

export type ShellInfo = {
  kind: string;
  path: string;
};

export type DoctorOptions = {
  version: string;
  authFile: string;
  /** Overrides the font that is looked for. */
  fontPath?: string;
  now?: number;
  readAuth?: () => Promise<AuthFile | null>;
  probeOauth?: () => Promise<boolean>;
  fetchModels?: () => Promise<readonly ModelSummary[]>;
  resolveShell?: () => ShellInfo | null;
};

const OAUTH_TOKEN_URL = "https://auth.openai.com/oauth/token";
/** Core treats a token as usable only while it has more than a minute left. */
const EXPIRY_MARGIN_MS = 60_000;

const GIT_BASH_CANDIDATES = [
  "C:\\Program Files\\Git\\bin\\bash.exe",
  "C:\\Program Files (x86)\\Git\\bin\\bash.exe",
];

const FONT_CANDIDATES = [
  join(homedir(), "AppData/Microsoft/Windows/Fonts/GeistMono-Regular.ttf"),
  join(
    homedir(),
    "AppData/Local/Microsoft/Windows/Fonts/GeistMono-Regular.ttf",
  ),
  "/Library/Fonts/GeistMono-Regular.ttf",
  "/System/Library/Fonts/GeistMono-Regular.ttf",
];

/** Every glyph the renderer draws. The same list as scripts/check-font.ts. */
const RENDERED_GLYPHS: readonly (readonly [string, number, string])[] = [
  ["●", 0x25cf, "event marker"],
  ["└", 0x2514, "result branch"],
  ["─", 0x2500, "branch and rules"],
  ["│", 0x2502, "frame bar"],
  ["╭", 0x256d, "frame corner"],
  ["╰", 0x2570, "frame corner"],
  ["›", 0x203a, "prompt marker"],
  ["·", 0x00b7, "separator"],
  ["…", 0x2026, "truncation"],
];

export type FontGlyph = { glyph: string; code: number; usage: string };
export type FontReport = { family: string; missing: readonly FontGlyph[] };

/** The Codex login file, which is shared with the Codex CLI. */
export function defaultAuthFilePath(): string {
  return join(homedir(), ".codex", "auth.json");
}

function describe(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

async function readAuthFile(path: string): Promise<AuthFile | null> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch {
    return null;
  }
  try {
    return JSON.parse(text) as AuthFile;
  } catch {
    throw new Error(`${path} is not valid JSON`);
  }
}

/**
 * Whether the OAuth endpoint can be reached. No credentials are sent, so this
 * only proves the path exists.
 */
async function probeOauthEndpoint(): Promise<boolean> {
  try {
    await fetch(OAUTH_TOKEN_URL, {
      method: "GET",
      signal: AbortSignal.timeout(10_000),
    });
    return true;
  } catch {
    return false;
  }
}

function findOnPath(name: string): string | undefined {
  const path = process.env["PATH"];
  if (path === undefined) return undefined;
  const names =
    process.platform === "win32"
      ? [name, `${name}.exe`, `${name}.cmd`, `${name}.bat`]
      : [name];
  for (const directory of path.split(delimiter)) {
    const trimmed = directory.trim().replace(/^"|"$/g, "");
    if (trimmed.length === 0) continue;
    for (const candidate of names) {
      const full = join(trimmed, candidate);
      if (existsSync(full)) return full;
    }
  }
  return undefined;
}

/** The shell the bash tool uses, and where that shell lives. */
export function defaultShellInfo(): ShellInfo | null {
  if (process.platform === "win32") {
    const gitBash = GIT_BASH_CANDIDATES.find((candidate) =>
      existsSync(candidate),
    );
    if (gitBash !== undefined) return { kind: "git-bash", path: gitBash };
    const powershell = findOnPath("powershell.exe");
    if (powershell !== undefined)
      return { kind: "powershell", path: powershell };
    return null;
  }
  for (const candidate of ["/bin/bash", "/usr/bin/bash"]) {
    if (existsSync(candidate)) return { kind: "git-bash", path: candidate };
  }
  const bash = findOnPath("bash");
  if (bash !== undefined) return { kind: "git-bash", path: bash };
  return null;
}

/** The expiry of a JWT, in milliseconds. The token itself is never kept. */
function jwtExpiry(token: string): number | null {
  const parts = token.split(".");
  const payload = parts[1];
  if (parts.length < 2 || payload === undefined) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { exp?: unknown };
    return typeof parsed.exp === "number" ? parsed.exp * 1000 : null;
  } catch {
    return null;
  }
}

type TokenState = {
  present: boolean;
  expiresAt: number | null;
  usable: boolean;
};

function tokenState(auth: AuthFile | null, now: number): TokenState {
  const token = auth?.tokens?.access_token;
  if (typeof token !== "string" || token.length === 0) {
    return { present: false, expiresAt: null, usable: false };
  }
  const expiresAt = jwtExpiry(token);
  return {
    present: true,
    expiresAt,
    usable: expiresAt !== null && expiresAt - now > EXPIRY_MARGIN_MS,
  };
}

function hasRefreshToken(auth: AuthFile | null): boolean {
  const token = auth?.tokens?.refresh_token;
  return typeof token === "string" && token.length > 0;
}

function when(timestamp: number, now: number): string {
  const stamp = new Date(timestamp).toISOString().replace("T", " ");
  const minutes = Math.round((timestamp - now) / 60_000);
  const sign = minutes < 0 ? "-" : "";
  const total = Math.abs(minutes);
  const days = Math.floor(total / (60 * 24));
  const hours = Math.floor((total % (60 * 24)) / 60);
  const rest = total % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  parts.push(`${hours}h`);
  parts.push(`${rest}m`);
  return `${stamp} (${sign}${parts.join(" ")})`;
}

function authFileCheck(
  options: DoctorOptions,
  auth: AuthFile | null,
  authError: string | null,
): Check {
  if (authError !== null) {
    return {
      name: "auth file",
      status: "fail",
      detail: authError,
      required: true,
    };
  }
  if (auth === null) {
    return {
      name: "auth file",
      status: "fail",
      detail: `no Codex login at ${options.authFile}. Run "codex login" once.`,
      required: true,
    };
  }
  return {
    name: "auth file",
    status: "pass",
    detail: options.authFile,
    required: true,
  };
}

function tokenCheck(
  _options: DoctorOptions,
  auth: AuthFile | null,
  authError: string | null,
  now: number,
): Check {
  if (authError !== null) {
    return {
      name: "token",
      status: "fail",
      detail: authError,
      required: true,
    };
  }
  if (auth === null) {
    return {
      name: "token",
      status: "fail",
      detail: "no access token, because there is no auth file",
      required: true,
    };
  }

  const state = tokenState(auth, now);
  if (!state.present) {
    return {
      name: "token",
      status: "fail",
      detail: "the auth file has no access token",
      required: true,
    };
  }
  if (state.expiresAt === null) {
    return {
      name: "token",
      status: "warn",
      detail:
        "an access token is present but its expiry is unknown, so morse will refresh before it uses it",
      required: true,
    };
  }
  if (!state.usable) {
    return {
      name: "token",
      status: "warn",
      detail: `the access token expired at ${when(state.expiresAt, now)}`,
      required: true,
    };
  }
  return {
    name: "token",
    status: "pass",
    detail: `an access token is usable until ${when(state.expiresAt, now)}`,
    required: true,
  };
}

async function refreshCheck(
  deps: DoctorOptions,
  auth: AuthFile | null,
  now: number,
): Promise<Check> {
  const state = tokenState(auth, now);
  const needed = !state.usable;

  let reachable = false;
  try {
    reachable = await deps.probeOauth!();
  } catch {
    reachable = false;
  }

  if (!needed) {
    return {
      name: "refresh",
      status: reachable ? "pass" : "warn",
      detail: reachable
        ? "not needed, the token is fresh, and the OAuth endpoint answers"
        : `not needed now, but ${OAUTH_TOKEN_URL} cannot be reached`,
      required: true,
    };
  }

  if (!hasRefreshToken(auth)) {
    return {
      name: "refresh",
      status: "fail",
      detail:
        'a refresh is needed and the auth file has no refresh token. Run "codex login" once.',
      required: true,
    };
  }
  if (!reachable) {
    return {
      name: "refresh",
      status: "fail",
      detail: `a refresh is needed and ${OAUTH_TOKEN_URL} cannot be reached`,
      required: true,
    };
  }
  return {
    name: "refresh",
    status: "pass",
    detail: "a refresh is needed and the OAuth endpoint answers",
    required: true,
  };
}

function shellCheck(options: DoctorOptions): Check {
  let shell: ShellInfo | null = null;
  try {
    shell = options.resolveShell!();
  } catch {
    shell = null;
  }
  if (shell === null) {
    return {
      name: "shell",
      status: "fail",
      detail: "no shell found. The bash tool needs Git Bash or powershell.exe.",
      required: true,
    };
  }
  return {
    name: "shell",
    status: "pass",
    detail: `${shell.kind}  ${shell.path}`,
    required: true,
  };
}

async function modelsCheck(options: DoctorOptions): Promise<Check> {
  let models: readonly ModelSummary[];
  try {
    models = await options.fetchModels!();
  } catch (error) {
    return {
      name: "models",
      status: "fail",
      detail: describe(error),
      required: true,
    };
  }
  if (models.length === 0) {
    return {
      name: "models",
      status: "fail",
      detail: "the catalog for this account is empty",
      required: true,
    };
  }
  return {
    name: "models",
    status: "pass",
    detail: `${models.length} model(s) for this account`,
    required: true,
    lines: models.map(
      (model) =>
        `${model.slug}  ctx=${model.contextWindow}  efforts=${model.reasoningLevels.join(", ")}`,
    ),
  };
}

async function fontCheck(options: DoctorOptions): Promise<Check> {
  const path = options.fontPath ?? FONT_CANDIDATES.find(existsSync);
  if (path === undefined) {
    return {
      name: "font",
      status: "warn",
      detail:
        "Geist Mono was not found, so the terminal's own font will be used",
      required: false,
    };
  }

  let bytes: ArrayBuffer;
  try {
    bytes = await Bun.file(path).arrayBuffer();
  } catch (error) {
    return {
      name: "font",
      status: "fail",
      detail: `could not read ${path}: ${describe(error)}`,
      required: false,
    };
  }

  const report = readFont(bytes);
  if (report.missing.length > 0) {
    return {
      name: "font",
      status: "fail",
      detail: `${report.family} is missing ${report.missing.length} of the ${RENDERED_GLYPHS.length} glyphs the renderer draws`,
      required: false,
      lines: report.missing.map(
        (glyph) =>
          `${glyph.glyph}  U+${glyph.code.toString(16).toUpperCase().padStart(4, "0")}  ${glyph.usage}`,
      ),
    };
  }
  return {
    name: "font",
    status: "pass",
    detail: `${report.family} has every glyph the renderer draws`,
    required: false,
  };
}

/** Runs every check. A check that throws is a failure of that check alone. */
export async function runDoctor(options: DoctorOptions): Promise<DoctorReport> {
  const now = options.now ?? Date.now();
  const readAuth = options.readAuth ?? (() => readAuthFile(options.authFile));
  const probeOauth = options.probeOauth ?? probeOauthEndpoint;
  const fetchModels = options.fetchModels ?? (() => listModels());
  const resolveShell = options.resolveShell ?? defaultShellInfo;
  const resolved: DoctorOptions = {
    ...options,
    now,
    readAuth,
    probeOauth,
    fetchModels,
    resolveShell,
  };

  const checks: Check[] = [
    {
      name: "version",
      status: "pass",
      detail: `morse ${options.version}`,
      required: true,
    },
  ];

  let auth: AuthFile | null = null;
  let authError: string | null = null;
  try {
    auth = await readAuth();
  } catch (error) {
    authError = describe(error);
  }

  checks.push(authFileCheck(resolved, auth, authError));
  checks.push(tokenCheck(resolved, auth, authError, now));
  checks.push(await refreshCheck(resolved, auth, now));
  checks.push(shellCheck(resolved));
  checks.push(await modelsCheck(resolved));
  checks.push(await fontCheck(resolved));

  return { checks };
}

/** The required checks that failed. */
export function failedChecks(report: DoctorReport): Check[] {
  return report.checks.filter(
    (check) => check.required && check.status === "fail",
  );
}

/** The exit code of the command. Non-zero when a required check failed. */
export function reportExitCode(report: DoctorReport): number {
  return failedChecks(report).length > 0 ? 1 : 0;
}

const STATUS_WIDTH = 4;
const NAME_WIDTH = 10;

export function formatReport(report: DoctorReport): string {
  const lines: string[] = ["morse doctor", ""];

  for (const check of report.checks) {
    lines.push(
      `  ${check.status.padEnd(STATUS_WIDTH)} ${check.name.padEnd(NAME_WIDTH)} ${check.detail}`,
    );
    for (const extra of check.lines ?? []) {
      lines.push(`  ${" ".repeat(STATUS_WIDTH + NAME_WIDTH + 3)}${extra}`);
    }
  }

  const failed = failedChecks(report);
  lines.push("");
  if (failed.length === 0) {
    lines.push("ready: morse can run.");
  } else {
    lines.push(
      `not ready: ${failed.map((check) => check.name).join(", ")} failed.`,
    );
  }

  return `${lines.join("\n")}\n`;
}

/* ------------------------------------------------------------------ */
/* The font                                                            */
/* ------------------------------------------------------------------ */

function tag(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );
}

function tableOffsets(view: DataView): Map<string, number> {
  const tables = new Map<string, number>();
  const tableCount = view.getUint16(4);
  for (let index = 0; index < tableCount; index += 1) {
    const record = 12 + index * 16;
    tables.set(tag(view, record), view.getUint32(record + 8));
  }
  return tables;
}

function familyName(view: DataView, base: number | undefined): string {
  if (base === undefined) return "(unknown)";
  const count = view.getUint16(base + 2);
  const stringOffset = view.getUint16(base + 4);
  for (let index = 0; index < count; index += 1) {
    const record = base + 6 + index * 12;
    const platform = view.getUint16(record);
    const nameId = view.getUint16(record + 6);
    if (nameId !== 1 || (platform !== 3 && platform !== 0)) continue;
    const length = view.getUint16(record + 8);
    const offset = view.getUint16(record + 10);
    const start = base + stringOffset + offset;
    let value = "";
    for (let index2 = 0; index2 < length; index2 += 2) {
      value += String.fromCharCode(view.getUint16(start + index2));
    }
    return value;
  }
  return "(unknown)";
}

function codepoints(view: DataView, base: number | undefined): Set<number> {
  const points = new Set<number>();
  if (base === undefined) return points;

  const subtableCount = view.getUint16(base + 2);
  let chosen = -1;
  let best = 0;
  for (let index = 0; index < subtableCount; index += 1) {
    const record = base + 4 + index * 8;
    const platform = view.getUint16(record);
    const encoding = view.getUint16(record + 2);
    const offset = base + view.getUint32(record + 4);
    const format = view.getUint16(offset);
    const score =
      platform === 3 && encoding === 10 && format === 12
        ? 5
        : platform === 3 && encoding === 1
          ? 4
          : platform === 0
            ? 2
            : 0;
    if (score > best) {
      best = score;
      chosen = offset;
    }
  }
  if (chosen < 0) return points;

  if (view.getUint16(chosen) === 12) {
    const groups = view.getUint32(chosen + 12);
    for (let index = 0; index < groups; index += 1) {
      const group = chosen + 16 + index * 12;
      const start = view.getUint32(group);
      const end = view.getUint32(group + 4);
      for (let code = start; code <= end && code - start < 5000; code += 1) {
        points.add(code);
      }
    }
    return points;
  }

  const segCount = view.getUint16(chosen + 6) / 2;
  const endCodes = chosen + 14;
  const startCodes = endCodes + segCount * 2 + 2;
  for (let segment = 0; segment < segCount; segment += 1) {
    const end = view.getUint16(endCodes + segment * 2);
    const start = view.getUint16(startCodes + segment * 2);
    for (let code = start; code <= end && code !== 0xffff; code += 1) {
      points.add(code);
    }
  }
  return points;
}

/** The family of a font and the glyphs it is missing. */
export function readFont(bytes: ArrayBuffer): FontReport {
  const view = new DataView(bytes);
  const tables = tableOffsets(view);
  const family = familyName(view, tables.get("name"));
  const points = codepoints(view, tables.get("cmap"));
  const missing: FontGlyph[] = [];
  for (const [glyph, code, usage] of RENDERED_GLYPHS) {
    if (!points.has(code)) missing.push({ glyph, code, usage });
  }
  return { family, missing };
}
