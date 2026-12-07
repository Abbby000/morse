import { expect, test } from "bun:test";
import { scanText } from "./check-secrets";

const prod = "packages/core/src/example.ts";

test("known token shapes are flagged with line numbers", () => {
  const awsPrefix = "AKIA";
  const aws = `${awsPrefix}IOSFODNN7EXAMPLE`;
  const github = `ghp_${"a".repeat(36)}`;
  const keyBlock = `-----BEGIN ${["RSA", "PRIVATE", "KEY"].join(" ")}-----`;
  const slackPrefix = "xoxb-";
  const slack = `${slackPrefix}1234567890abc`;
  const source = [
    `const a = "${aws}";`,
    "clean line",
    `const b = "${github}";`,
    keyBlock,
    slack,
  ].join("\n");
  const hits = scanText(source, prod);
  expect(hits.map((h) => [h.line, h.rule])).toEqual([
    [1, "aws-access-key"],
    [3, "github-token"],
    [4, "private-key"],
    [5, "slack-token"],
  ]);
});

test("ordinary config text does not match", () => {
  const source = [
    'const mode = "production";',
    'const label = "task-sk-analysis";',
    'export const docs = "see the private key handling guide";',
  ].join("\n");
  expect(scanText(source, prod)).toEqual([]);
});

test("the scanner's own files are allowlisted", () => {
  const awsPrefix = "AKIA";
  const aws = `${awsPrefix}IOSFODNN7EXAMPLE`;
  expect(scanText(aws, "scripts/check-secrets.ts")).toEqual([]);
});
