import tseslintParser from "@typescript-eslint/parser";
import tseslintPlugin from "@typescript-eslint/eslint-plugin";
import ts from "typescript";

// typescript-eslint reads programs through the TypeScript 6 API while the
// repo type-checks with TypeScript 7. Programs are built from the repo
// tsconfigs so type-aware rules see the same files tsc sees. The meta
// package is not imported because it refuses to load under TypeScript 7.
function programFor(configPath) {
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  if (config.error) {
    throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, "\n"));
  }
  const parsed = ts.parseJsonConfigFileContent(
    config.config,
    ts.sys,
    import.meta.dirname,
    undefined,
    configPath,
  );
  return ts.createProgram(parsed.fileNames, parsed.options);
}

const programs = [
  programFor(`${import.meta.dirname}/tsconfig.json`),
  programFor(`${import.meta.dirname}/tsconfig.scripts.json`),
];

const typeCheckedRules =
  tseslintPlugin.configs["recommended-type-checked"]?.rules ?? {};

export default [
  {
    ignores: ["node_modules/**", "dist/**", ".git/**", "**/*.generated.ts"],
  },
  {
    files: [
      "apps/**/*.ts",
      "apps/**/*.tsx",
      "packages/**/*.ts",
      "packages/**/*.tsx",
      "scripts/**/*.ts",
      "evals/**/*.ts",
    ],
    languageOptions: {
      parser: tseslintParser,
      parserOptions: {
        programs,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      "@typescript-eslint": tseslintPlugin,
    },
    rules: {
      ...typeCheckedRules,
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "@typescript-eslint/no-unnecessary-type-assertion": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-unsafe-argument": "warn",
      "@typescript-eslint/no-unsafe-assignment": "warn",
      "@typescript-eslint/no-unsafe-call": "warn",
      "@typescript-eslint/no-unsafe-member-access": "warn",
      "@typescript-eslint/no-unsafe-return": "warn",
      // Async stubs that return a fixed value are idiomatic in tests here.
      "@typescript-eslint/require-await": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
];
