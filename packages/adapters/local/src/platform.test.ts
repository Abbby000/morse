import { afterEach, expect, test } from "bun:test";
import {
  _resetShellCacheForTests,
  posixShellPath,
  resolveShell,
  shellInvocation,
} from "./platform";

const originalPlatform = process.platform;
const originalShell = process.env["SHELL"];

afterEach(() => {
  Object.defineProperty(process, "platform", { value: originalPlatform });
  if (originalShell === undefined) delete process.env["SHELL"];
  else process.env["SHELL"] = originalShell;
  _resetShellCacheForTests();
});

test("resolveShell uses git-bash on non-windows", () => {
  Object.defineProperty(process, "platform", { value: "linux" });
  process.env["SHELL"] = process.execPath;
  _resetShellCacheForTests();
  expect(resolveShell()).toBe("git-bash");
  expect(shellInvocation("git-bash", "echo hi").file).toBe(process.execPath);
});

test("resolveShell honors SHELL on non-windows", () => {
  Object.defineProperty(process, "platform", { value: "darwin" });
  process.env["SHELL"] = process.execPath;
  _resetShellCacheForTests();
  expect(resolveShell()).toBe("git-bash");
  expect(shellInvocation("git-bash", "echo hi")).toEqual({
    file: process.execPath,
    args: ["-c", "echo hi"],
  });
});

test("posixShellPath ignores a SHELL with embedded arguments", () => {
  Object.defineProperty(process, "platform", { value: "linux" });
  process.env["SHELL"] = "  /bin/bash -l  ";
  const path = posixShellPath();
  expect(path === "/bin/bash" || path === "/bin/sh").toBe(true);
  expect(shellInvocation("git-bash", "echo hi").file).toBe(path);
});

test("powershell invocation is explicit", () => {
  expect(shellInvocation("powershell", "Write-Output hi")).toEqual({
    file: "powershell.exe",
    args: ["-NoProfile", "-NonInteractive", "-Command", "Write-Output hi"],
  });
});
