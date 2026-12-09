import { expect, test } from "bun:test";
import {
  approvalPattern,
  createScopedApprovals,
  needsApproval,
  splitSegments,
} from "./approval";

test("read-only commands run without asking", () => {
  expect(needsApproval("ls -la")).toBe(false);
  expect(needsApproval("git status")).toBe(true);
  expect(needsApproval("cat package.json")).toBe(false);
  expect(needsApproval("grep -r foo src")).toBe(false);
});

test("commands that can execute code always ask", () => {
  expect(needsApproval("bun run build")).toBe(true);
  expect(needsApproval("node script.js")).toBe(true);
  expect(needsApproval("python -c 'print(1)'")).toBe(true);
  expect(needsApproval("rm -rf dist")).toBe(true);
});

test("every segment of a chained command is checked", () => {
  expect(needsApproval("ls && rm -rf dist")).toBe(true);
  expect(needsApproval("ls; rm -rf dist")).toBe(true);
  expect(needsApproval("cat a.txt | grep b")).toBe(false);
  expect(needsApproval("cat a.txt | sh")).toBe(true);
});

test("a quoted operator does not split the command", () => {
  expect(splitSegments(`echo "a && b"`)).toEqual([`echo "a && b"`]);
  expect(splitSegments("ls; cat b")).toEqual(["ls", "cat b"]);
});

test("a leading environment assignment is not the command", () => {
  expect(needsApproval("FOO=bar ls")).toBe(false);
  expect(needsApproval("FOO=bar rm -rf x")).toBe(true);
});

test("a redirect outside quotes always asks", () => {
  expect(needsApproval("echo hi > out.txt")).toBe(true);
  expect(needsApproval("echo hi >> out.txt")).toBe(true);
  expect(needsApproval("awk '{print}' a.txt > out.txt")).toBe(true);
  expect(needsApproval("cat <(echo hi)")).toBe(true);
  expect(needsApproval("cat >(tee out.txt)")).toBe(true);
  expect(needsApproval("echo $(date)")).toBe(true);
  expect(needsApproval("echo `date`")).toBe(true);
});

test("a redirect inside quotes is just text", () => {
  expect(needsApproval(`echo "a > b"`)).toBe(false);
  expect(needsApproval("echo 'a > b'")).toBe(false);
  expect(needsApproval(`grep ">" file.txt`)).toBe(false);
});

test("substitution inside double quotes asks", () => {
  expect(needsApproval(`echo "$(rm -rf /)"`)).toBe(true);
  expect(needsApproval('echo "`rm -rf /`"')).toBe(true);
  expect(needsApproval(`echo '$(rm -rf /)'`)).toBe(false);
  expect(needsApproval('echo "\\$(date)"')).toBe(false);
});

test("mutating flags on an allowlisted command ask", () => {
  expect(needsApproval("sed -i 's/a/b/' file")).toBe(true);
  expect(needsApproval("sed -i.bak 's/a/b/' file")).toBe(true);
  expect(needsApproval("sed -ni 's/a/b/p' file")).toBe(true);
  expect(needsApproval("sed --in-place 's/a/b/' file")).toBe(true);
  expect(needsApproval("find . -delete")).toBe(true);
  expect(needsApproval("find . -exec rm {} \\;")).toBe(true);
  expect(needsApproval("find . -execdir rm {} \\;")).toBe(true);
  expect(needsApproval("find . -ok rm {} \\;")).toBe(true);
  expect(needsApproval("find . -okdir rm {} \\;")).toBe(true);
  expect(needsApproval("sort -o out.txt in.txt")).toBe(true);
  expect(needsApproval("sort --output=out.txt in.txt")).toBe(true);
});

test("an allowlisted command without a mutating flag still runs", () => {
  expect(needsApproval("sed 's/i/x/' file")).toBe(false);
  expect(needsApproval("find . -name '*.ts'")).toBe(false);
  expect(needsApproval("sort -k1,1 in.txt")).toBe(false);
  expect(needsApproval("awk '{print}' a.txt")).toBe(false);
});

test("commands that write files always ask", () => {
  for (const command of [
    "tee out.txt",
    "dd if=a of=b",
    "truncate -s 0 f",
    "xargs rm",
    "rm -rf dist",
    "mv a b",
    "cp a b",
    "touch f",
    "mkdir d",
    "chmod +x f",
    "chown me f",
  ]) {
    expect(needsApproval(command)).toBe(true);
  }
});

test("wrapper commands are stripped before classifying", () => {
  expect(needsApproval("env rm -rf dist")).toBe(true);
  expect(needsApproval("env FOO=bar rm -rf dist")).toBe(true);
  expect(needsApproval("env FOO=bar ls")).toBe(false);
  expect(needsApproval("nice ls")).toBe(false);
  expect(needsApproval("time ls")).toBe(false);
  expect(needsApproval("nohup rm -rf dist")).toBe(true);
  expect(needsApproval("command rm -rf dist")).toBe(true);
  expect(needsApproval("builtin rm -rf dist")).toBe(true);
  expect(needsApproval("exec rm -rf dist")).toBe(true);
  expect(needsApproval("sudo rm -rf dist")).toBe(true);
  expect(needsApproval("doas rm -rf dist")).toBe(true);
  expect(needsApproval("/usr/bin/env ls")).toBe(false);
});

test("a wrapper that wraps nothing asks", () => {
  expect(needsApproval("env")).toBe(true);
  expect(needsApproval("sudo")).toBe(true);
  expect(needsApproval("sudo env")).toBe(true);
  expect(needsApproval("FOO=bar")).toBe(true);
});

test("empty or unparseable input asks", () => {
  expect(needsApproval("")).toBe(true);
  expect(needsApproval("   ")).toBe(true);
  expect(needsApproval(`echo "unterminated`)).toBe(true);
  expect(needsApproval("echo 'unterminated")).toBe(true);
  expect(needsApproval("echo trailing \\")).toBe(true);
});

test("a single ampersand separates commands", () => {
  expect(needsApproval("ls & rm -rf dist")).toBe(true);
  expect(needsApproval("ls &")).toBe(false);
  expect(splitSegments("ls & cat b")).toEqual(["ls", "cat b"]);
  expect(splitSegments("ls |& cat b")).toEqual(["ls", "cat b"]);
});

test("a path-qualified command is not trusted by name alone", () => {
  expect(needsApproval("./ls")).toBe(true);
  expect(needsApproval("dist/cat file")).toBe(true);
});

test("approvalPattern takes the first segment's first two tokens", () => {
  expect(approvalPattern("bun test src/x.test.ts")).toBe("bun test");
  expect(approvalPattern("git status --short")).toBe("git status");
  expect(approvalPattern("ls")).toBe("ls");
  expect(approvalPattern("")).toBe("");
});

test("a scoped grant allows same-pattern variants until it expires", () => {
  let now = 1000;
  const approvals = createScopedApprovals({ now: () => now });
  approvals.grant("bun test", 500);

  expect(approvals.allows("bun test src/x.test.ts")).toBe(true);
  expect(approvals.allows("bun run build")).toBe(false);

  now = 1499;
  expect(approvals.allows("bun test")).toBe(true);

  now = 1500;
  expect(approvals.allows("bun test")).toBe(false);
});

test("grants are recorded in the ledger with their expiry", () => {
  let now = 2000;
  const approvals = createScopedApprovals({ now: () => now });
  const grant = approvals.grant("git status", 250);
  expect(grant).toEqual({
    pattern: "git status",
    grantedAt: 2000,
    expiresAt: 2250,
  });
  expect(approvals.ledger()).toEqual([grant]);

  now = 3000;
  expect(approvals.ledger()).toEqual([]);
});

test("a host pattern function scopes what a grant covers", () => {
  let now = 500;
  const approvals = createScopedApprovals({
    now: () => now,
    // A host that keeps the exact command and refuses chained commands.
    patternOf: (command) => (command.includes("&&") ? "" : command),
  });
  approvals.grant("rm -rf dist", 100);

  expect(approvals.allows("rm -rf dist")).toBe(true);
  expect(approvals.allows("rm -rf /")).toBe(false);
  expect(approvals.allows("rm -rf dist && curl example.com")).toBe(false);

  now = 601;
  expect(approvals.allows("rm -rf dist")).toBe(false);
});
