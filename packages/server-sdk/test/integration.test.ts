import { createServer, type Server as HttpServer } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { Server as SocketIOServer } from "socket.io";
import { io, type Socket } from "socket.io-client";
import { z } from "zod";
import type { Ack, PartyError, PartyResumeResult, PartySession, PartySnapshot } from "@backline/protocol";
import {
  InMemoryPartyStore,
  createBacklineServer,
  defineGame,
  type BacklineServer,
  type GameDefinition
} from "../src/index.js";

type Client = Socket;

interface Harness {
  httpServer: HttpServer;
  ioServer: SocketIOServer;
  runtime: BacklineServer;
  store: InMemoryPartyStore;
  url: string;
  clients: Client[];
  connect(): Promise<Client>;
  close(): Promise<void>;
}

const harnesses: Harness[] = [];

afterEach(async () => {
  await Promise.all(harnesses.splice(0).map((harness) => harness.close()));
});

function success<T>(result: Ack<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error.code}: ${result.error.message}`);
  }
  return result.data;
}

function emitAck<T>(socket: Client, event: string, payload: unknown): Promise<Ack<T>> {
  return new Promise((resolve, reject) => {
    socket.timeout(1_000).emit(event, payload, (error: Error | null, response: Ack<T>) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(response);
    });
  });
}

function onceMatching<T>(socket: Client, event: string, predicate: (value: T) => boolean): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off(event, listener);
      reject(new Error(`Timed out waiting for ${event}.`));
    }, 1_000);
    const listener = (value: T) => {
      if (!predicate(value)) {
        return;
      }
      clearTimeout(timeout);
      socket.off(event, listener);
      resolve(value);
    };
    socket.on(event, listener);
  });
}

async function eventually(predicate: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 1_000;
  while (!(await predicate())) {
    if (Date.now() >= deadline) {
      throw new Error("Condition was not met in time.");
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

async function createHarness(options: {
  now?: () => number;
  partyIdleTtlMs?: number;
  game?: GameDefinition;
  store?: InMemoryPartyStore;
  onError?: (error: unknown) => void;
  cleanupIntervalMs?: number;
} = {}): Promise<Harness> {
  const httpServer = createServer();
  const ioServer = new SocketIOServer(httpServer, { transports: ["websocket"] });
  const store = options.store ?? new InMemoryPartyStore();
  const runtime = createBacklineServer({
    io: ioServer,
    store,
    game: options.game,
    now: options.now,
    partyIdleTtlMs: options.partyIdleTtlMs,
    cleanupIntervalMs: options.cleanupIntervalMs ?? 60_000,
    onError: options.onError
  });
  await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const address = httpServer.address();
  if (!address || typeof address === "string") {
    throw new Error("Expected a TCP listener.");
  }
  const clients: Client[] = [];
  const harness: Harness = {
    httpServer,
    ioServer,
    runtime,
    store,
    url: `http://127.0.0.1:${address.port}`,
    clients,
    async connect(): Promise<Client> {
      const client = io(this.url, { transports: ["websocket"], forceNew: true });
      clients.push(client);
      await new Promise<void>((resolve, reject) => {
        client.once("connect", resolve);
        client.once("connect_error", reject);
      });
      return client;
    },
    async close(): Promise<void> {
      runtime.stop();
      clients.forEach((client) => client.close());
      await ioServer.close();
      if (httpServer.listening) {
        await new Promise<void>((resolve, reject) =>
          httpServer.close((error) => (error ? reject(error) : resolve()))
        );
      }
    }
  };
  harnesses.push(harness);
  return harness;
}

describe("Backline realtime protocol", () => {
  it("allows only one membership per socket, including concurrent requests", async () => {
    const harness = await createHarness();
    const host = await harness.connect();
    const requests = await Promise.all([
      emitAck<PartySession>(host, "party:create", {}),
      emitAck<PartySession>(host, "party:create", {})
    ]);
    expect(requests.filter((result) => result.ok)).toHaveLength(1);
    expect(requests.filter((result) => !result.ok)).toEqual([
      { ok: false, error: { code: "BAD_REQUEST", message: "This connection already belongs to a party." } }
    ]);
    const created = success(requests.find((result) => result.ok)!);
    expect(await emitAck(host, "party:join", { code: created.code })).toMatchObject({ ok: false });
    expect(await emitAck(host, "party:resume", {
      partyId: created.partyId, resumeToken: created.resumeToken
    })).toMatchObject({ ok: false });
    host.disconnect();
    await eventually(async () => (await harness.store.getById(created.partyId))?.emptySince !== null);
    expect((await harness.store.getById(created.partyId))?.participants).toEqual([]);
  });

  it("finishes disconnect cleanup when the socket leaves during party creation", async () => {
    let release!: () => void;
    let createdId = "";
    const gate = new Promise<void>((resolve) => { release = resolve; });
    class DelayedStore extends InMemoryPartyStore {
      override async create(party: Parameters<InMemoryPartyStore["create"]>[0]): Promise<void> {
        createdId = party.id;
        await gate;
        await super.create(party);
      }
    }
    const harness = await createHarness({ store: new DelayedStore() });
    const host = await harness.connect();
    host.emit("party:create", {});
    await eventually(async () => createdId !== "");
    host.disconnect();
    release();
    await eventually(async () => {
      const party = await harness.store.getById(createdId);
      return party !== null && party.emptySince !== null;
    });
    expect((await harness.store.getById(createdId))?.participants).toEqual([]);
  });

  it("reports scheduled cleanup failures without unhandled rejections", async () => {
    const errors: unknown[] = [];
    const failure = new Error("Store unavailable");
    class FailingStore extends InMemoryPartyStore {
      override async listEmptyBefore(): Promise<never> { throw failure; }
    }
    await createHarness({ store: new FailingStore(), cleanupIntervalMs: 5, onError: (error) => errors.push(error) });
    await eventually(async () => errors.length > 0);
    expect(errors[0]).toBe(failure);
  });

  it("reports disconnect persistence failures without unhandled rejections", async () => {
    const errors: unknown[] = [];
    const failure = new Error("Store unavailable");
    class FailingStore extends InMemoryPartyStore {
      fail = false;
      override async save(party: Parameters<InMemoryPartyStore["save"]>[0]): Promise<void> {
        if (this.fail) throw failure;
        await super.save(party);
      }
    }
    const store = new FailingStore();
    const harness = await createHarness({ store, onError: (error) => errors.push(error) });
    const host = await harness.connect();
    success(await emitAck<PartySession>(host, "party:create", {}));
    store.fail = true;
    host.disconnect();
    await eventually(async () => errors.length > 0);
    expect(errors[0]).toBe(failure);
  });

  it("shows pending users, joins named users, and permits only the host to start", async () => {
    const harness = await createHarness();
    const host = await harness.connect();
    const guest = await harness.connect();

    const created = success(await emitAck<PartySession>(host, "party:create", {}));
    expect(created.party.participants).toMatchObject([{ status: "pending", name: null, connected: true }]);
    success(await emitAck<PartySnapshot>(host, "party:set-name", { name: "Alex" }));

    const hostSeesPending = onceMatching<PartySnapshot>(
      host,
      "party:state",
      (party) => party.participants.length === 2 && party.participants.some((participant) => participant.status === "pending")
    );
    const joined = success(await emitAck<PartySession>(guest, "party:join", { code: created.code }));
    const pendingState = await hostSeesPending;
    expect(pendingState.participants.find((participant) => participant.id === joined.participantId)).toMatchObject({
      name: null,
      status: "pending",
      connected: true
    });

    success(await emitAck<PartySnapshot>(guest, "party:set-name", { name: "Sam" }));
    const nonHostResult = await emitAck<PartySnapshot>(guest, "party:start-game", { excludePending: false });
    expect(nonHostResult).toMatchObject({ ok: false, error: { code: "NOT_HOST" } });

    const started = success(await emitAck<PartySnapshot>(host, "party:start-game", { excludePending: false }));
    expect(started.phase).toBe("game");
    expect(started.participants).toHaveLength(2);
    expect(started.participants.every((participant) => participant.status === "joined")).toBe(true);
  });

  it("requires host confirmation before starting without pending users", async () => {
    const harness = await createHarness();
    const host = await harness.connect();
    const pendingGuest = await harness.connect();
    const created = success(await emitAck<PartySession>(host, "party:create", {}));
    success(await emitAck<PartySnapshot>(host, "party:set-name", { name: "Alex" }));
    success(await emitAck<PartySession>(pendingGuest, "party:join", { code: created.code }));

    const confirmationRequired = await emitAck<PartySnapshot>(host, "party:start-game", { excludePending: false });
    expect(confirmationRequired).toMatchObject({ ok: false, error: { code: "PENDING_PARTICIPANTS" } });

    const removed = onceMatching<PartyError>(
      pendingGuest,
      "party:error",
      (error) => error.code === "REMOVED_FROM_PARTY"
    );
    const started = success(await emitAck<PartySnapshot>(host, "party:start-game", { excludePending: true }));
    await removed;
    expect(started.phase).toBe("game");
    expect(started.participants).toHaveLength(1);
  });

  it("resumes named users and cleans up empty parties after the configured TTL", async () => {
    let currentTime = 0;
    const harness = await createHarness({ now: () => currentTime, partyIdleTtlMs: 100 });
    const host = await harness.connect();
    const created = success(await emitAck<PartySession>(host, "party:create", {}));
    success(await emitAck<PartySnapshot>(host, "party:set-name", { name: "Alex" }));

    host.disconnect();
    await eventually(async () => (await harness.store.getById(created.partyId))?.participants[0]?.status === "disconnected");

    const returningHost = await harness.connect();
    const resumed = success(
      await emitAck<PartyResumeResult>(returningHost, "party:resume", {
        partyId: created.partyId,
        resumeToken: created.resumeToken
      })
    );
    expect(resumed.party.participants[0]).toMatchObject({ id: created.participantId, name: "Alex", connected: true });

    returningHost.disconnect();
    await eventually(async () => (await harness.store.getById(created.partyId))?.emptySince === currentTime);
    currentTime = 101;
    expect(await harness.runtime.runCleanup()).toBe(1);
    expect(await harness.store.getById(created.partyId)).toBeNull();
  });

  it("validates and routes fork-defined game events", async () => {
    const game = defineGame({
      eventSchemas: { "message:send": z.object({ text: z.string().min(1) }) },
      handlers: {
        "message:send": ({ party, updateGameState, broadcastGameEvent }, payload) => {
          // A game owns its state, not the framework's participant lifecycle.
          party.participants.length = 0;
          updateGameState({ lastMessage: payload.text });
          broadcastGameEvent("message:received", payload);
        }
      }
    });
    const harness = await createHarness({ game });
    const host = await harness.connect();
    const created = success(await emitAck<PartySession>(host, "party:create", {}));
    success(await emitAck<PartySnapshot>(host, "party:set-name", { name: "Alex" }));
    success(await emitAck<PartySnapshot>(host, "party:start-game", { excludePending: false }));

    const broadcast = onceMatching<{ type: string; payload: { text: string } }>(
      host,
      "game:event",
      (event) => event.type === "message:received"
    );
    success(await emitAck<void>(host, "game:event", { type: "message:send", payload: { text: "Hi" } }));
    expect(await broadcast).toEqual({ type: "message:received", payload: { text: "Hi" } });
    expect((await harness.store.getById(created.partyId))?.gameState).toEqual({ lastMessage: "Hi" });
    expect((await harness.store.getById(created.partyId))?.participants).toHaveLength(1);

    const invalid = await emitAck<void>(host, "game:event", { type: "message:send", payload: { text: "" } });
    expect(invalid).toMatchObject({ ok: false, error: { code: "INVALID_GAME_EVENT" } });
  });
});
