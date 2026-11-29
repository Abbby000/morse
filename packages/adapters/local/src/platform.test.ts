import { afterEach, expect, test } from "bun:test";
import {
  _resetShellCacheForTests,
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
  process.env["SHELL"] = "/bin/bash";
  _resetShellCacheForTests();
  expect(resolveShell()).toBe("git-bash");
  expect(shellInvocation("git-bash", "echo hi").file).toBe("/bin/bash");
});

test("resolveShell honors SHELL on non-windows", () => {
  Object.defineProperty(process, "platform", { value: "darwin" });
  process.env["SHELL"] = "/bin/zsh";
  _resetShellCacheForTests();
  expect(resolveShell()).toBe("git-bash");
  expect(shellInvocation("git-bash", "echo hi")).toEqual({
    file: "/bin/zsh",
    args: ["-c", "echo hi"],
  });
});

test("powershell invocation is explicit", () => {
  expect(shellInvocation("powershell", "Write-Output hi")).toEqual({
    file: "powershell.exe",
    args: ["-NoProfile", "-NonInteractive", "-Command", "Write-Output hi"],
  });
});
