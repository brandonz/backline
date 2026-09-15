# Server SDK and stores

`@backline/server-sdk` is the framework runtime used by the server application.
It exports `createBacklineServer`, `defineGame`, both store implementations, and
the store interfaces.

## Create the runtime

```ts
import { Server } from "socket.io";
import {
  InMemoryPartyStore,
  createBacklineServer
} from "@backline/server-sdk";
import { game } from "./game.js";

const io = new Server(httpServer);
const runtime = createBacklineServer({
  io,
  store: new InMemoryPartyStore(),
  game,
  partyIdleTtlMs: 60 * 60 * 1000,
  cleanupIntervalMs: 60 * 1000,
  onError: (error) => logger.error(error)
});

// During graceful shutdown:
runtime.stop();
```

`store` and `game` are optional. Without them, the runtime uses the in-memory
store and an empty game definition. `runCleanup()` is also returned for tests or
manually triggered cleanup.

## Define a game

```ts
import { z } from "zod";
import { defineGame } from "@backline/server-sdk";

export const game = defineGame({
  createInitialState: ({ party }) => ({
    round: 1,
    scores: Object.fromEntries(party.participants.map((p) => [p.id, 0]))
  }),
  eventSchemas: {
    answer: z.object({ answer: z.string().trim().min(1).max(80) })
  },
  handlers: {
    answer: async ({ party, participant, updateGameState, broadcastGameEvent }, payload) => {
      const state = party.gameState as { round: number; scores: Record<string, number> };

      updateGameState({ ...state });
      broadcastGameEvent("answer-received", {
        participantId: participant.id,
        round: state.round,
        answerLength: payload.answer.length
      });
    }
  },
  joinPolicy: "lobby-only"
});
```

The keys of `eventSchemas` determine the accepted inbound event types and infer
each handler's second `payload` argument. An event must have both a schema and a
handler. Validation occurs before the handler runs.

Handler context provides an isolated party snapshot, the sending participant,
`updateGameState(nextState)`, and `broadcastGameEvent(type, payload)`. Changes
are persisted before queued broadcasts are emitted. Throwing aborts the
operation and is reported as an internal error.

Treat game state and event payloads as JSON-compatible data. Redis persistence
uses JSON, and all game state is public to party members. Backline does not
runtime-validate outbound game events; the game implementation owns those
contracts.

## Join policy

- `lobby-only` is the default and rejects joins after game start.
- `allow-during-game` permits late joins. The participant remains pending until
  a valid name is submitted.

This is intentionally the only framework-level game policy. Round structure,
answers, scores, roles, teams, timers, and winners belong in the game module.

## PartyStore

A store implements party persistence and code lookup:

```ts
interface PartyStore {
  create(party: StoredParty): Promise<void>;
  getById(id: string): Promise<StoredParty | null>;
  getByCode(code: string): Promise<StoredParty | null>;
  save(party: StoredParty): Promise<void>;
  delete(id: string): Promise<void>;
  listEmptyBefore(cutoff: number): Promise<StoredParty[]>;
}
```

`create` throws `PartyCodeConflictError` on a code collision. Implementations
must preserve the ID-to-code relationship, return isolated values, and support
locating empty parties for cleanup.

### In-memory store

`InMemoryPartyStore` is the local default. It is fast and dependency-free, but
all parties disappear when the process exits.

### Redis store

`RedisPartyStore` stores records by ID, maps codes to IDs, and maintains a
sorted-set index of `emptySince`. Its constructor accepts a small Redis-like
interface, so the SDK does not require a particular client library.

The included server app adapts `ioredis` when `REDIS_URL` is configured. Redis
commands update related keys separately rather than as one transaction; custom
production adapters can implement stronger atomicity if needed.

## Runtime guarantees and limits

Within one process, keyed mutexes serialize operations per socket and party.
Snapshots and stored values are cloned to prevent mutation leaks. Token checks
use SHA-256 hashes and timing-safe comparison.

The SDK does not currently provide account authentication, rate limiting,
moderation, a maximum party size, host transfer, distributed locking, or a
Socket.IO cluster adapter. Add the relevant controls for an internet-facing
game without moving game mechanics into the framework core.
