export {};

const base = "http://127.0.0.1:4123";
const token = process.env["MORSE_API_TOKEN"];

if (token === undefined || token === "") {
  console.error("MORSE_API_TOKEN must be set for the smoke test");
  process.exit(1);
}

async function hit(path: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (path !== "/health") headers.set("authorization", `Bearer ${token}`);
  return fetch(base + path, { ...init, headers });
}

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown): void {
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  -> ${JSON.stringify(detail)}`}`,
  );
  if (!ok) failures += 1;
}

for (let attempt = 0; attempt < 30; attempt += 1) {
  try {
    const health = await fetch(base + "/health");
    if (health.ok) break;
  } catch {
    await Bun.sleep(500);
  }
}

const health = await fetch(base + "/health");
check("GET /health returns 200 ok", health.status === 200, await health.text());

const anonymous = await fetch(base + "/sessions");
check(
  "GET /sessions without a token returns 401",
  anonymous.status === 401,
  anonymous.status,
);

const listed = await hit("/sessions");
const listedBody = (await listed.json()) as { sessions?: unknown[] };
check(
  "GET /sessions returns a list",
  listed.status === 200 && Array.isArray(listedBody.sessions),
  { status: listed.status, body: listedBody },
);

const created = await hit("/sessions", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    cwd: ".",
    model: process.env["MORSE_MODEL"],
    effort: "high",
  }),
});
const createdBody = (await created.json()) as { id?: string };
check(
  "POST /sessions returns 201 with id",
  created.status === 201 && typeof createdBody.id === "string",
  { status: created.status, body: createdBody },
);
const sessionId = createdBody.id ?? "";

if (sessionId) {
  const got = await hit(`/sessions/${sessionId}`);
  const gotBody = (await got.json()) as { id?: string; cwd?: string };
  check(
    "GET /sessions/:id returns the session",
    got.status === 200 && gotBody.id === sessionId,
    { status: got.status, body: gotBody },
  );

  const missing = await hit("/sessions/not-a-real-id");
  check(
    "GET /sessions/:id for unknown id is 404",
    missing.status === 404,
    missing.status,
  );

  const events = await hit(`/sessions/${sessionId}/events`);
  const eventsType = events.headers.get("content-type") ?? "";
  check(
    "GET /sessions/:id/events answers SSE",
    events.status === 200 && eventsType.startsWith("text/event-stream"),
    { status: events.status, eventsType },
  );

  const eventsMissing = await hit("/sessions/not-a-real-id/events");
  check(
    "GET /sessions/:id/events for unknown id is 404",
    eventsMissing.status === 404,
    eventsMissing.status,
  );

  const invalid = await hit(`/sessions/${sessionId}/runs`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  check(
    "POST /sessions/:id/runs without prompt is 400",
    invalid.status === 400,
    invalid.status,
  );

  const run = await hit(`/sessions/${sessionId}/runs`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ prompt: "say hi" }),
  });
  const contentType = run.headers.get("content-type") ?? "";
  check(
    "POST /sessions/:id/runs answers SSE",
    run.status === 200 && contentType.startsWith("text/event-stream"),
    { status: run.status, contentType },
  );
  if (run.body !== null) {
    const reader = run.body.getReader();
    for (;;) {
      const { done } = await reader.read();
      if (done) break;
    }
  }
  check(
    "SSE stream opened with a content-type",
    contentType.startsWith("text/event-stream"),
    contentType,
  );

  const del = await hit(`/sessions/${sessionId}`, { method: "DELETE" });
  check("DELETE /sessions/:id returns 204", del.status === 204, del.status);
  if (events.body !== null) await events.body.cancel();
}

const models = await hit("/models");
check(
  "GET /models answers with a valid token",
  models.status !== 401 && models.status !== 404,
  { status: models.status },
);

const notFound = await hit("/nope");
check("unknown route is 404", notFound.status === 404, notFound.status);

if (failures > 0) {
  console.log(`smoke: ${failures} check(s) failed`);
  process.exit(1);
}
console.log("smoke: all checks passed");
process.exit(0);
