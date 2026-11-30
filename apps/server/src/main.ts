import { createMorseServer } from "./index";

const server = createMorseServer();

const shutdown = (): void => {
  void server.stop().then(() => {
    process.exit(0);
  });
};

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

console.log(`morse server listening on http://${server.host}:${server.port}`);
if (server.tokenGenerated) {
  console.log(`API token: ${server.apiToken}`);
  console.log("Set MORSE_API_TOKEN to use a fixed token.");
}
