import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkModules } from "./check-modules";

function fixture(): { root: string; cleanup(): void } {
  const root = mkdtempSync(join(tmpdir(), "morse-modules-"));
  return {
    root,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

function writeManifest(root: string, manifest: unknown): void {
  writeFileSync(join(root, "modules.json"), JSON.stringify(manifest));
}

function writeModule(root: string, files: Record<string, string>): void {
  const directory = join(root, "packages/example");
  mkdirSync(directory, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(directory, name), content);
  }
}

test("a valid module passes", () => {
  const { root, cleanup } = fixture();
  try {
    writeManifest(root, {
      version: 1,
      modules: [{ directory: "packages/example", files: ["index.ts"] }],
    });
    writeModule(root, { "index.ts": "export {};\n" });

    expect(checkModules(root)).toEqual([]);
  } finally {
    cleanup();
  }
});

test("an unsupported manifest version is rejected", () => {
  const { root, cleanup } = fixture();
  try {
    writeManifest(root, { version: 2, modules: [] });

    expect(checkModules(root)).toEqual(["unsupported module manifest version"]);
  } finally {
    cleanup();
  }
});

test("a listed file that is missing fails", () => {
  const { root, cleanup } = fixture();
  try {
    writeManifest(root, {
      version: 1,
      modules: [
        {
          directory: "packages/example",
          files: ["index.ts", "missing.ts"],
        },
      ],
    });
    writeModule(root, { "index.ts": "export {};\n" });

    expect(checkModules(root)).toEqual([
      "packages/example/missing.ts is missing",
    ]);
  } finally {
    cleanup();
  }
});

test("banned generic filenames fail", () => {
  const { root, cleanup } = fixture();
  try {
    writeManifest(root, {
      version: 1,
      modules: [
        {
          directory: "packages/example",
          files: ["index.ts", "utils.ts", "helpers.ts"],
        },
      ],
    });
    writeModule(root, {
      "index.ts": "export {};\n",
      "utils.ts": "export {};\n",
      "helpers.ts": "export {};\n",
    });

    expect([...checkModules(root)].sort()).toEqual(
      [
        "packages/example/utils.ts is too generic",
        "packages/example/helpers.ts is too generic",
      ].sort(),
    );
  } finally {
    cleanup();
  }
});

test("an index.ts that exports nothing fails", () => {
  const { root, cleanup } = fixture();
  try {
    writeManifest(root, {
      version: 1,
      modules: [{ directory: "packages/example", files: ["index.ts"] }],
    });
    writeModule(root, { "index.ts": "const value = 1;\n" });

    expect(checkModules(root)).toEqual([
      "packages/example/index.ts exports nothing",
    ]);
  } finally {
    cleanup();
  }
});
