/**
 * Question: does TypeScript 7.0.2's CommonJS/default interop expose `ts.sys`
 * and the config APIs the way scripts/verify-stack.ts:120 expects?
 * Expected (TS 5.x): default import has readConfigFile, parseJsonConfigFileContent, sys.readFile.
 * Run: bun run .agents/work/probes/typescript-7-api.ts
 */
const mod = await import("typescript");
const def = (mod as any).default;
const ns = mod as any;
for (const [label, value] of [["default", def], ["namespace", ns]] as const) {
  console.log(`--- ${label} ---`);
  console.log("typeof:", typeof value);
  console.log("keys:", Object.keys(value ?? {}).slice(0, 25).join(", "));
  console.log("sys:", typeof value?.sys, "sys.readFile:", typeof value?.sys?.readFile);
  console.log("readConfigFile:", typeof value?.readConfigFile);
  console.log("parseJsonConfigFileContent:", typeof value?.parseJsonConfigFileContent);
  console.log("flattenDiagnosticMessageText:", typeof value?.flattenDiagnosticMessageText);
  console.log("ModuleKind.ESNext:", value?.ModuleKind?.ESNext, "ModuleResolutionKind.Bundler:", value?.ModuleResolutionKind?.Bundler, "JsxEmit.ReactJSX:", value?.JsxEmit?.ReactJSX);
}
