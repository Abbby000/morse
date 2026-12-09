import { describe, expect, test } from "bun:test";
import type { SessionProtocol } from "@morse/core/protocols";
import {
  createSocketServer,
  type AttachSessionTransportLike,
  type ByteStreamPeerLike,
  type SessionTransportHandleLike,
} from "./socket-server";

function fakeHandler(): SessionProtocol {
  return {
    version: "1.0.0",
    handshake: (profile) => ({ accepted: true, profile }),
    dispatch: async (request) => ({ jsonrpc: "2.0", id: request.id ?? null }),
    eventsFrom: async function* () {},
  };
}

type AttachCall = {
  handler: SessionProtocol;
  peer: ByteStreamPeerLike;
  options: { readonly replayFromSeq?: number } | undefined;
  received: string[];
  transport: { closed: boolean };
};

/** Recording stand-in for core's attachSessionTransport: echoes lines back. */
function fakeAttach(): {
  attach: AttachSessionTransportLike;
  calls: AttachCall[];
} {
  const calls: AttachCall[] = [];
  const attach: AttachSessionTransportLike = (handler, peer, options) => {
    const call: AttachCall = {
      handler,
      peer,
      options,
      received: [],
      transport: { closed: false },
    };
    calls.push(call);
    const handle: SessionTransportHandleLike = {
      get closed() {
        return call.transport.closed;
      },
      close() {
        call.transport.closed = true;
      },
    };
    peer.onData?.((chunk) => {
      const text =
        typeof chunk === "string"
          ? chunk
          : new TextDecoder().decode(chunk);
      call.received.push(text);
      void peer.write(`echo:${text}`);
    });
    peer.onClose?.(() => {
      call.transport.closed = true;
    });
    return handle;
  };
  return { attach, calls };
}

async function waitFor(
  done: () => boolean,
  what: string,
): Promise<void> {
  const deadline = Date.now() + 3000;
  while (!done()) {
    if (Date.now() > deadline)
      throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

async function connectClient(port: number) {
  let buffer = "";
  const lines: string[] = [];
  let closed = false;
  const socket = await Bun.connect({
    hostname: "127.0.0.1",
    port,
    socket: {
      data(_socket, data) {
        buffer += new TextDecoder().decode(data);
        const parts = buffer.split("\n");
        buffer = parts.pop() ?? "";
        for (const line of parts) lines.push(line);
      },
      close() {
        closed = true;
      },
    },
  });
  return {
    socket,
    lines,
    get closed() {
      return closed;
    },
    write: (text: string) => socket.write(text),
    waitForLines: (count: number) =>
      waitFor(() => lines.length >= count, `${count} lines`),
  };
}

describe("createSocketServer", () => {
  test("binds an ephemeral loopback port and round-trips lines over a real socket", async () => {
    const { attach, calls } = fakeAttach();
    const server = createSocketServer({
      createHandler: fakeHandler,
      attachTransport: attach,
    });
    try {
      expect(server.hostname).toBe("127.0.0.1");
      expect(server.port).toBeGreaterThan(0);

      const client = await connectClient(server.port);
      client.write("hello\n");
      await client.waitForLines(1);
      expect(client.lines).toEqual(["echo:hello"]);
      expect(calls).toHaveLength(1);
      expect(calls[0]?.received).toEqual(["hello\n"]);

      // Server-initiated write reaches the client as its own line.
      void calls[0]?.peer.write("push\n");
      await client.waitForLines(2);
      expect(client.lines).toEqual(["echo:hello", "push"]);

      client.socket.end();
    } finally {
      server.stop();
    }
  });

  test("replayFromSeq is resolved per connection", async () => {
    const { attach, calls } = fakeAttach();
    const server = createSocketServer({
      createHandler: fakeHandler,
      attachTransport: attach,
      replayFromSeq: (index) => (index === 0 ? undefined : 3),
    });
    try {
      const first = await connectClient(server.port);
      await waitFor(() => calls.length >= 1, "first attach");
      expect(calls[0]?.options?.replayFromSeq).toBeUndefined();
      first.socket.end();

      const second = await connectClient(server.port);
      await waitFor(() => calls.length >= 2, "second attach");
      expect(calls[1]?.options?.replayFromSeq).toBe(3);
      second.socket.end();
    } finally {
      server.stop();
    }
  });

  test("a throwing handler factory closes only that connection", async () => {
    const { attach, calls } = fakeAttach();
    let attempts = 0;
    const server = createSocketServer({
      createHandler: () => {
        attempts += 1;
        if (attempts === 1) throw new Error("handler unavailable");
        return fakeHandler();
      },
      attachTransport: attach,
    });
    try {
      const first = await connectClient(server.port);
      await waitFor(() => first.closed, "first client close");
      expect(calls).toHaveLength(0);

      const second = await connectClient(server.port);
      second.write("still alive\n");
      await second.waitForLines(1);
      expect(second.lines).toEqual(["echo:still alive"]);
      second.socket.end();
    } finally {
      server.stop();
    }
  });

  test("write after the client disconnects does not throw", async () => {
    const { attach, calls } = fakeAttach();
    const server = createSocketServer({
      createHandler: fakeHandler,
      attachTransport: attach,
    });
    try {
      const client = await connectClient(server.port);
      await waitFor(() => calls.length >= 1, "attach");
      client.socket.end();
      await waitFor(
        () => calls[0]?.transport.closed === true,
        "transport close",
      );
      expect(() => {
        void calls[0]?.peer.write("late\n");
      }).not.toThrow();
    } finally {
      server.stop();
    }
  });

  test("stop closes active sockets and refuses new connections", async () => {
    const { attach } = fakeAttach();
    const server = createSocketServer({
      createHandler: fakeHandler,
      attachTransport: attach,
    });
    const client = await connectClient(server.port);
    client.write("before stop\n");
    await client.waitForLines(1);

    server.stop();
    server.stop();
    await waitFor(() => client.closed, "client close after stop");
    await expect(
      Bun.connect({
        hostname: "127.0.0.1",
        port: server.port,
        socket: { data() {} },
      }),
    ).rejects.toThrow();
  });
});
