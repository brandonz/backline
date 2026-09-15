# Platform architecture

Backline separates generic party coordination from game-specific behavior. The
protocol defines the boundary; the two SDKs implement each side of it; the apps
are deployable examples that compose those pieces.

## Components

```text
Expo app (iOS / Android / web)
  └─ @backline/client-sdk
       └─ Socket.IO protocol ── @backline/protocol
                                  │
Fastify + Socket.IO server        │
  └─ @backline/server-sdk ────────┘
       ├─ game definition supplied by the fork
       └─ PartyStore
            ├─ in-memory (default)
            └─ Redis (optional)
```

### `@backline/protocol`

The protocol package is the public contract shared by server and clients. It
owns Zod input schemas, event names, TypeScript payload types, party snapshots,
and the stable error-code set. It contains no networking or game rules.

### `@backline/server-sdk`

The server SDK owns party lifecycle and authorization. It validates every
incoming payload, serializes mutations per socket and party, stores resume-token
hashes, publishes state, routes validated game events, and removes abandoned
parties. `defineGame` is its extension point.

### `@backline/client-sdk`

The client SDK owns the Socket.IO connection and client session. A React
provider exposes party actions and state, restores persisted credentials after
reconnection, and provides typed game-event send and subscription helpers.

### Applications

`apps/server` configures Fastify, CORS, logging, the store, the cleanup runtime,
and the placeholder game definition. `apps/client` supplies session storage and
three routes: start, lobby, and a replaceable game screen.

## Data ownership

The server is authoritative. A `StoredParty` contains the public party state
plus a SHA-256 resume-token hash for each participant. Clients receive
`PartySnapshot` values, which omit all token hashes and clone nested game data
before crossing the boundary.

Every participant also receives a `PartySession` when creating or joining. It
contains the party ID, participant ID, and the only raw copy of that
participant's resume token. The client persists these credentials locally.

Game state is deliberately opaque to Backline. It is initialized and changed
only by the game definition, but is included in party snapshots and therefore
visible to every party member. Do not place secrets or participant-private data
in it.

## Concurrency model

Lifecycle operations are serialized by socket and by party inside one server
process. This prevents double joins and conflicting updates in the common
single-process deployment. Store implementations clone values so callers cannot
mutate persisted records accidentally.

Redis provides persistence, code lookup, and cleanup indexing. It does not make
the runtime horizontally scalable by itself: locks and Socket.IO rooms remain
process-local. See [Operations](operations.md) before running multiple server
instances.

## Intended extension boundary

Game forks normally change only:

- `apps/server/src/game.ts`, to define state, event schemas, and handlers;
- `apps/client/src/game/GameScreen.tsx`, to implement the game UI;
- optionally shared game types in a new workspace package.

Party codes, lobby membership, names, host authorization, reconnection, state
broadcasting, and cleanup should remain framework concerns.
