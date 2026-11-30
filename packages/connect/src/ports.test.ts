import { expect, test } from "bun:test";
import type {
  ConnectCatalogPort,
  ConnectCommandPort,
  ConnectHostPort,
  ConnectManager,
} from "./types";

test("the three ports compose into the manager", () => {
  const catalog = {} as ConnectCatalogPort;
  const commands = {} as ConnectCommandPort;
  const host = {} as ConnectHostPort;
  const manager: ConnectManager = { ...catalog, ...commands, ...host };
  expect(manager).toBeDefined();
});

test("the command port owns every mutation", () => {
  const mutations = [
    "addKey",
    "removeKey",
    "selectKey",
    "refresh",
    "use",
    "useCodex",
    "useCodexModel",
    "setEffort",
    "loginChatGpt",
    "exportCredentialRef",
    "importCredentialRef",
  ] as const satisfies readonly (keyof ConnectCommandPort)[];
  expect(mutations).toHaveLength(11);
});
