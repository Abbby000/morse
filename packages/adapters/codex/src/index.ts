import { createTokenSource } from "./auth";
import { CODEX_BASE_URL, defaultAuthFile } from "./config";
import { fetchModels } from "./models";
import { requestTurn } from "./provider";

export { createTokenSource, type TokenSourceOptions } from "./auth";
export { CLIENT_VERSION, CODEX_BASE_URL, defaultAuthFile } from "./config";
export { fetchModels, listModels } from "./models";
export { encodeHistory, requestTurn } from "./provider";
export { parseSse, type SseFrame } from "./sse";

/** The Codex implementation of every remote adapter slot. */
export const codexAdapter = {
  requestTurn,
  fetchModels,
  createCredentials: createTokenSource,
  defaultAuthFile,
  baseUrl: CODEX_BASE_URL,
};
