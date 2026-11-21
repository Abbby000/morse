const ESC = String.fromCharCode(27);

export const ANSI = Object.freeze({
  reset: `${ESC}[0m`,
  bold: `${ESC}[1m`,
  dim: `${ESC}[2m`,
});

export type ThemeRole =
  "accent" | "success" | "warning" | "error" | "muted" | "border" | "surface";

export type InkColor = "black" | "red" | "green" | "yellow" | "cyan" | "white";

export type ThemeToken = {
  readonly ink: InkColor;
  readonly ansi: string;
};

export const THEME = Object.freeze({
  accent: { ink: "cyan", ansi: `${ESC}[36m` },
  success: { ink: "green", ansi: `${ESC}[32m` },
  warning: { ink: "yellow", ansi: `${ESC}[33m` },
  error: { ink: "red", ansi: `${ESC}[31m` },
  muted: { ink: "white", ansi: ANSI.dim },
  border: { ink: "yellow", ansi: `${ESC}[33m` },
  surface: { ink: "black", ansi: `${ESC}[40m` },
} satisfies Record<ThemeRole, ThemeToken>);

export function ansiRole(
  role: ThemeRole,
  text: string,
  enabled: boolean,
): string {
  return enabled ? `${THEME[role].ansi}${text}${ANSI.reset}` : text;
}
