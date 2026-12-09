/**
 * Generated from architecture.json by `bun run docs:generate`. Do not edit.
 */
export type BoundaryAllow = {
  readonly builtins: boolean;
  readonly self: boolean;
  readonly external: "none" | "listed" | "all";
  readonly packages: readonly string[];
  readonly deepImportDenied: readonly string[];
};

export type BoundaryRule = {
  readonly name: string;
  readonly src: string;
  readonly relativeBase: string;
  readonly allow: BoundaryAllow;
  readonly deny: readonly string[];
};

export const BOUNDARY_RULES: readonly BoundaryRule[] = [
  {
    name: "@morse/ui",
    src: "packages/ui/src",
    relativeBase: "packages/ui/src",
    allow: {
      builtins: false,
      self: false,
      external: "none",
      packages: [],
      deepImportDenied: [],
    },
    deny: [],
  },
  {
    name: "@morse/connect",
    src: "packages/connect/src",
    relativeBase: "packages/connect/src",
    allow: {
      builtins: true,
      self: false,
      external: "listed",
      packages: ["@morse/core", "drizzle-orm", "zod"],
      deepImportDenied: [],
    },
    deny: [],
  },
  {
    name: "@morse/ontology",
    src: "packages/ontology/src",
    relativeBase: "packages/ontology/src",
    allow: {
      builtins: false,
      self: false,
      external: "none",
      packages: [],
      deepImportDenied: [],
    },
    deny: [],
  },
  {
    name: "@morse/core",
    src: "packages/core/src",
    relativeBase: "packages/core/src",
    allow: {
      builtins: true,
      self: false,
      external: "all",
      packages: ["@morse/ontology"],
      deepImportDenied: [],
    },
    deny: [
      "@morse/ui",
      "@morse/cli",
      "@morse/connect",
      "@morse/adapters-codex",
      "@morse/adapters-local",
      "ink",
      "react",
    ],
  },
  {
    name: "@morse/cli",
    src: "apps/cli/src",
    relativeBase: "apps/cli/src",
    allow: {
      builtins: true,
      self: false,
      external: "all",
      packages: ["@morse/ontology"],
      deepImportDenied: [
        "@morse/core",
        "@morse/connect",
        "@morse/adapters-codex",
        "@morse/adapters-local",
      ],
    },
    deny: [],
  },
  {
    name: "@morse/server",
    src: "apps/server/src",
    relativeBase: "apps/server/src",
    allow: {
      builtins: true,
      self: false,
      external: "listed",
      packages: [
        "@morse/core",
        "@morse/connect",
        "@morse/adapters-codex",
        "@morse/adapters-local",
        "@morse/ontology",
      ],
      deepImportDenied: [],
    },
    deny: [],
  },
  {
    name: "@morse/adapters-codex",
    src: "packages/adapters/codex/src",
    relativeBase: "packages/adapters/codex/src",
    allow: {
      builtins: true,
      self: true,
      external: "listed",
      packages: ["@morse/core"],
      deepImportDenied: [],
    },
    deny: [],
  },
  {
    name: "@morse/adapters-local",
    src: "packages/adapters/local/src",
    relativeBase: "packages/adapters/local/src",
    allow: {
      builtins: true,
      self: true,
      external: "listed",
      packages: ["@morse/core"],
      deepImportDenied: [],
    },
    deny: [],
  },
];
