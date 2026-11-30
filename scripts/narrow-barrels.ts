import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
const targets: readonly {
  readonly file: string;
  readonly package: string;
  readonly groups: Readonly<Record<string, readonly string[]>>;
}[] = [
  {
    file: "packages/core/src/index.ts",
    package: "@morse/core",
    groups: {
      compose: ["composeRuntime", "toolGrants", "RuntimeComposition"],
      capabilities: [
        "capabilityId",
        "createCapabilityRegistry",
        "toolCapabilityId",
        "Capability",
        "CapabilityGrant",
        "CapabilityId",
        "CapabilityRegistry",
        "CapabilityScope",
      ],
      sandbox: [
        "checkLimits",
        "checkNetwork",
        "checkPath",
        "OPEN_POLICY",
        "PathCheck",
        "SandboxPolicy",
      ],
      skills: [
        "createSkillRegistry",
        "parseSkill",
        "selectSkills",
        "skillId",
        "skillInstructions",
        "Skill",
        "SkillId",
        "SkillRegistry",
      ],
      prompt: [
        "buildSystemPrompt",
        "orderedSections",
        "PromptSection",
        "SystemPromptInput",
      ],
      context: [
        "assembleContext",
        "estimateTokens",
        "AssembledContext",
        "ContextFragment",
      ],
      kernel: [
        "createKernel",
        "Kernel",
        "KernelEvent",
        "KernelPhase",
        "KernelState",
      ],
      errors: ["MorseError", "ErrorKind"],
      runtime: [
        "createCoreRuntime",
        "reloadCoreRuntime",
        "startCoreRuntimeReload",
        "CoreRuntime",
      ],
      "model-selection": [
        "contextBudget",
        "pickDefault",
        "resolveModel",
        "ModelSummary",
      ],
    },
  },
  {
    file: "packages/ui/src/index.ts",
    package: "@morse/ui",
    groups: {
      css: ["CSS_PREFIX", "cssVariables"],
      format: [
        "displayPath",
        "formatCount",
        "formatDuration",
        "formatTokenColumn",
        "formatTokens",
        "truncate",
        "truncateToWidth",
      ],
      glyphs: [
        "GLYPH",
        "GLYPHS",
        "SPINNER_FRAMES",
        "glyphWidth",
        "isSingleCellGlyph",
        "GlyphSpec",
        "SpinnerFrame",
      ],
      text: [
        "inline",
        "parseMarkdown",
        "parseMarkdownStreaming",
        "MarkdownBlock",
        "MarkdownParseOptions",
        "TableAlign",
      ],
      theme: [
        "ANSI",
        "DARK",
        "LIGHT",
        "THEMES",
        "THEME_MODES",
        "bg256",
        "contrastRatio",
        "fg256",
        "isThemeMode",
        "paintRole",
        "relativeLuminance",
        "resolveTheme",
        "Theme",
        "ThemeColor",
        "ThemeMode",
        "ThemeRole",
      ],
      tones: [
        "TONE_ROLE",
        "lineText",
        "plain",
        "toneColor",
        "toneRole",
        "Line",
        "Span",
        "Tone",
      ],
    },
  },
];

const workspaceRoots = [
  "apps/cli/src",
  "apps/server/src",
  "packages/core/src",
  "packages/connect/src",
  "packages/ui/src",
  "packages/adapters/codex/src",
  "packages/adapters/local/src",
] as const;

function sourceFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSyncSafe(directory)) {
    const path = `${directory}/${entry}`;
    if (entry.endsWith(".ts") || entry.endsWith(".tsx")) files.push(path);
    else if (
      entry !== "node_modules" &&
      entry !== "dist" &&
      !entry.includes(".")
    )
      files.push(...sourceFiles(path));
  }
  return files;
}

function readdirSyncSafe(directory: string): string[] {
  try {
    return readdirSync(resolve(root, directory));
  } catch {
    return [];
  }
}

let changed = 0;
for (const target of targets) {
  const moduleBySymbol = new Map<string, string>();
  for (const [module, symbols] of Object.entries(target.groups)) {
    for (const symbol of symbols) moduleBySymbol.set(symbol, module);
  }
  for (const rootDir of workspaceRoots) {
    for (const file of sourceFiles(rootDir)) {
      if (file.endsWith("index.ts")) continue;
      const source = readFileSync(resolve(root, file), "utf8");
      let next = source;
      for (const match of source.matchAll(
        /import\s+(type\s+)?\{([^}]*)\}\s+from\s+["']@morse\/[a-z-]+["']/g,
      )) {
        const whole = match[0];
        const typeOnly = match[1] !== undefined;
        const names = match[2]!
          .split(",")
          .map((name) => name.trim())
          .filter((name) => name !== "");
        const byModule = new Map<string, string[]>();
        const unknown: string[] = [];
        for (const name of names) {
          const plain = name.replace(/^type\s+/, "");
          const module = moduleBySymbol.get(plain);
          if (module === undefined) {
            unknown.push(name);
            continue;
          }
          byModule.set(module, [...(byModule.get(module) ?? []), name]);
        }
        if (unknown.length > 0 || byModule.size === 0) continue;
        const replacement = [...byModule.entries()]
          .map(([module, group]) => {
            const specifier = `${target.package}/${module}`;
            const clause = typeOnly
              ? `import type { ${group.join(", ")} } from "${specifier}"`
              : `import { ${group.join(", ")} } from "${specifier}"`;
            return clause;
          })
          .join("\n");
        next = next.replace(whole, replacement);
      }
      if (next !== source) {
        writeFileSync(resolve(root, file), next);
        changed += 1;
      }
    }
  }
}
console.log(`narrowed imports in ${changed} files`);
