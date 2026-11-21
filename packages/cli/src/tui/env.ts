import type { ThemeMode } from "@morse/ui";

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
