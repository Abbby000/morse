import { createMorseAgent, embedHost, openSession } from "@morse/sdk";

const turns: string[] = [];

const agent = createMorseAgent({
  createEndpoint: embedHost({
    runTurn: async ({ text }) => {
      turns.push(text);
    },
    createSessionId: () => "demo-session",
    now: () => "2026-12-09T00:00:00.000Z",
  }),
  tools: [{ name: "read" }],
});

const session = await openSession(agent, {
  cwd: "/workspace",
  grants: ["session:write"],
});

const unsubscribe = session.events((event) => {
  console.log(event.seq, event.type, event.sessionId);
});

await session.send("summarize the README");
unsubscribe();
await session.close();
console.log("turns:", JSON.stringify(turns));
console.log("session:", session.sessionId);
