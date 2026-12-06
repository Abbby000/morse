import type { Line } from "../theme/tones";

export type TableAlign = "left" | "center" | "right" | null;

export type MarkdownBlock =
  | { readonly kind: "heading"; readonly level: number; readonly line: Line }
  | { readonly kind: "paragraph"; readonly lines: readonly Line[] }
  | {
      readonly kind: "code";
      readonly language: string | undefined;
      readonly lines: readonly string[];
    }
  | {
      readonly kind: "list";
      readonly ordered: boolean;
      readonly orderedStart?: number;
      readonly items: readonly Line[];
    }
  | { readonly kind: "quote"; readonly lines: readonly Line[] }
  | { readonly kind: "rule" }
  | {
      readonly kind: "table";
      readonly header: readonly Line[];
      readonly align: readonly TableAlign[];
      readonly rows: readonly (readonly Line[])[];
    };

export type MarkdownParseOptions = {
  /** Streaming frame: close any construct left open at EOF instead of emitting raw markers. */
  readonly streaming?: boolean;
};

export type LinkRef = { readonly href: string; readonly title?: string };
export type LinkRefs = ReadonlyMap<string, LinkRef>;
