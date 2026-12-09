import { describe, expect, test } from "bun:test";
import { enMessages, type MessageCatalog, type MessageKey } from "./en";

const expectedKeys: MessageKey[] = [
  "approvalAllowOnce",
  "approvalAllowOnceConsequence",
  "approvalAllowSession",
  "approvalAllowSessionConsequence",
  "approvalDeny",
  "approvalDenyConsequence",
  "approvalPrompt",
  "loading",
  "reconnecting",
  "unknownEvent",
];

function message(catalog: MessageCatalog, key: MessageKey): string {
  return catalog[key];
}

describe("english message catalog", () => {
  test("every declared message key is present exactly once", () => {
    expect(Object.keys(enMessages).sort()).toEqual([...expectedKeys].sort());
  });

  test("the catalog satisfies the complete MessageCatalog record", () => {
    const catalog: MessageCatalog = enMessages;
    for (const key of expectedKeys) {
      const text = message(catalog, key);
      expect(typeof text).toBe("string");
      expect(text.trim().length).toBeGreaterThan(0);
      expect(text).toBe(text.trim());
    }
  });

  test("shared surface strings read by key with their exact wording", () => {
    expect(message(enMessages, "loading")).toBe("Loading...");
    expect(message(enMessages, "reconnecting")).toBe("Reconnecting...");
    expect(message(enMessages, "unknownEvent")).toBe("Unknown event");
    expect(message(enMessages, "approvalPrompt")).toBe("Allow command?");
    expect(message(enMessages, "approvalAllowOnce")).toBe("allow once");
    expect(message(enMessages, "approvalAllowSession")).toBe(
      "allow for session",
    );
    expect(message(enMessages, "approvalDeny")).toBe("deny");
  });
});
