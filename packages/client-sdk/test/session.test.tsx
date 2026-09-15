import React from "react";
import { act, create } from "react-test-renderer";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { BacklineProvider, partyRoute, useParty } from "../src/index.js";

const sockets = vi.hoisted(() => [] as any[]);
vi.mock("socket.io-client", () => ({
  io: () => {
    const listeners = new Map<string, (...args: any[]) => void>();
    const socket = {
      connected: false,
      response: { ok: true, data: null } as any,
      on: (event: string, callback: (...args: any[]) => void) => listeners.set(event, callback),
      fire: (event: string, ...args: any[]) => listeners.get(event)?.(...args),
      connect: vi.fn(() => { socket.connected = true; socket.fire("connect"); }),
      disconnect: vi.fn(() => { socket.connected = false; }),
      removeAllListeners: () => listeners.clear(),
      timeout: () => socket,
      emit: (_event: string, _payload: unknown, callback: Function) => callback(null, socket.response)
    };
    sockets.push(socket);
    return socket;
  }
}));

let client: ReturnType<typeof useParty>;
let root: ReturnType<typeof create> | undefined;
const credentials = { partyId: "party", participantId: "self", resumeToken: "token" };
const party = { id: "party", phase: "lobby", participants: [{ id: "self", status: "joined" }] } as any;
const storage = () => ({ read: vi.fn(async () => null as any), write: vi.fn(async () => {}), clear: vi.fn(async () => {}) });
function Probe() { client = useParty(); return null; }
async function mount(store = storage()) {
  await act(async () => { root = create(<BacklineProvider endpoint="test" storage={store}><Probe /></BacklineProvider>); });
  return sockets.at(-1);
}
beforeEach(() => { sockets.length = 0; (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; });

it("does not connect after unmount while storage is loading", async () => {
  let resolve!: (value: null) => void;
  const store = storage();
  store.read.mockImplementation(() => new Promise((done) => { resolve = done; }));
  const socket = await mount(store);
  await act(async () => root!.unmount());
  root = undefined;
  await act(async () => resolve(null));
  expect(socket.connect).not.toHaveBeenCalled();
});

it("keeps recovery credentials on a transient resume failure", async () => {
  const store = storage();
  store.read.mockResolvedValue(credentials);
  // Hold startup so the transport response can be configured first.
  let resolve!: (value: any) => void;
  store.read.mockImplementation(() => new Promise((done) => { resolve = done; }));
  const socket = await mount(store);
  socket.response = { ok: false, error: { code: "INTERNAL_ERROR", message: "Try again" } };
  await act(async () => resolve(credentials));
  expect(store.clear).not.toHaveBeenCalled();
  expect(client.lastError?.code).toBe("INTERNAL_ERROR");
  socket.response = { ok: true, data: { ...credentials, party } };
  await act(async () => socket.fire("connect"));
  expect(client.party).toEqual(party);
});

it("clears permanently invalid recovery credentials", async () => {
  const store = storage();
  let resolve!: (value: any) => void;
  store.read.mockImplementation(() => new Promise((done) => { resolve = done; }));
  const socket = await mount(store);
  socket.response = { ok: false, error: { code: "INVALID_RESUME_TOKEN", message: "Expired" } };
  await act(async () => resolve(credentials));
  expect(store.clear).toHaveBeenCalledOnce();
  expect(client.selfParticipantId).toBeNull();
  expect(client.isRestoring).toBe(false);
});

it("clears an excluded session and reconnects for a fresh party", async () => {
  const store = storage();
  const socket = await mount(store);
  socket.response = { ok: true, data: { ...credentials, party } };
  await act(async () => { await client.createParty(); });
  await act(async () => {
    socket.fire("party:error", { code: "REMOVED_FROM_PARTY", message: "Removed" });
    socket.fire("disconnect", "io server disconnect");
  });
  expect(client.party).toBeNull();
  expect(client.selfParticipantId).toBeNull();
  expect(store.clear).toHaveBeenCalledOnce();
  expect(socket.connect).toHaveBeenCalledTimes(2);
});

it("retains a live session and reports failed persistence without rejecting", async () => {
  const store = storage();
  store.write.mockRejectedValue(new Error("Storage unavailable"));
  const socket = await mount(store);
  socket.response = { ok: true, data: { ...credentials, party } };
  await act(async () => { expect(await client.createParty()).toBe(true); });
  expect(client.party).toEqual(party);
  expect(client.lastError?.message).toContain("could not save");
});

it("delivers every game event in a burst and supports unsubscribing", async () => {
  const socket = await mount();
  const listener = vi.fn();
  const unsubscribe = client.subscribeGameEvents(listener);
  await act(async () => {
    socket.fire("game:event", { type: "first", payload: 1 });
    socket.fire("game:event", { type: "second", payload: 2 });
  });
  expect(listener.mock.calls.map(([event]) => event.type)).toEqual(["first", "second"]);
  unsubscribe();
  await act(async () => socket.fire("game:event", { type: "third", payload: 3 }));
  expect(listener).toHaveBeenCalledTimes(2);
});

it("keeps late joiners in the lobby until named", () => {
  const running = { ...party, phase: "game", participants: [{ id: "self", status: "pending" }] };
  expect(partyRoute(running, "self")).toBe("/lobby");
  running.participants[0].status = "joined";
  expect(partyRoute(running, "self")).toBe("/game");
  expect(partyRoute(running, "removed")).toBe("/");
});
