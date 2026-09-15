# Backline

Backline is a framework for real-time party connections. It ships a Node.js server, shared socket protocol, and an Expo client for iOS, Android, and web.

## Run locally

```sh
pnpm install
pnpm dev
```

`pnpm dev` starts the Fastify/Socket.IO server and Expo. The server listens on `http://localhost:3001`; `GET /health` returns `{ "status": "ok" }`. Press `w` in the Expo terminal to launch the browser client, scan its QR code for a native client, or run `pnpm --filter @backline/client-app web` to launch web directly.

Use `cp apps/server/.env.example apps/server/.env` to configure deployment values. The default is an in-memory store. To run Redis locally, use:

```sh
docker compose --profile redis up -d
REDIS_URL=redis://127.0.0.1:6379 pnpm dev:server
```

`RedisPartyStore` provides durable shared party state. Scaling Socket.IO across
multiple server instances additionally requires a distributed Socket.IO adapter
and distributed party locking, which are intentionally not enabled by this
single-node starter.

Redis persistence does not reconcile live connection flags after a process crash.
Parties marked connected at the time of a crash may require administrative cleanup.
Deployments needing crash recovery must add presence leases or startup reconciliation.

## Party protocol

Socket actions use acknowledgement responses shaped as `{ ok: true, data }` or `{ ok: false, error }` and broadcasts use `party:state`, `party:error`, and `game:event`.

- `party:create` creates a host in the pending-name state and returns a one-time resume token.
- `party:join` creates a pending participant from a four-character party code.
- `party:resume` reconnects a previously named participant with its saved token.
- `party:set-name` promotes a pending participant to joined.
- `party:start-game` is host-only. If pending participants exist, retry with `{ excludePending: true }` after host confirmation.
- `game:event` dispatches an event declared by the fork's game module.

Parties are deleted 60 minutes after the last connection leaves. Set `PARTY_IDLE_TTL_MS` to change that value.

## Forking a game

Replace [apps/server/src/game.ts](apps/server/src/game.ts) with a `defineGame` call. It can declare Zod event schemas, handlers, initial opaque state, and `joinPolicy: "allow-during-game"` when drop-in players are appropriate. Backline does not impose turns, rounds, scores, or timers.

Replace [apps/client/src/game/GameScreen.tsx](apps/client/src/game/GameScreen.tsx) with the fork's game UI. `useParty` exposes the synchronized party, connection state, most recent game event, and `sendGameEvent`. The client keeps resume credentials in SecureStore on iOS/Android and local storage on web, then automatically restores a valid party session on launch.

Set `EXPO_PUBLIC_SERVER_URL` from [apps/client/.env.example](apps/client/.env.example) when testing on a physical device; use the machine's LAN address rather than `127.0.0.1`.

### Extension boundaries

- A socket belongs to one party. Repeated create/join/resume requests on an attached socket are rejected.
- Game handlers receive isolated party snapshots. Change game state through `updateGameState`; Backline owns membership and phase changes.
- `eventSchemas` validates incoming commands. Outgoing broadcasts and opaque game state are defined by the fork; keep them JSON-serializable for consistent Socket.IO and Redis behavior. All participants receive the game state, so do not put hidden cards, answers, or other player secrets in it.
- `lastGameEvent` is a display convenience. Use `subscribeGameEvents` for effects that must receive every event, including multiple events in one render cycle. Return its unsubscribe function from a React effect:

```tsx
const { subscribeGameEvents } = useParty<{ "sound:play": { name: string } }>();
useEffect(() => subscribeGameEvents((event) => {
  playSound(event.payload.name);
}), [subscribeGameEvents]);
```

The hook's event type parameter provides compile-time payload checking; it does not perform runtime validation. Share your event types/schemas between client and server in a fork. Pending drop-in players stay in the lobby until they submit a name, even if the game has started.

## Verification

```sh
pnpm test
pnpm check
```

The Socket.IO suite covers party creation, pending/joined state, host authorization, pending-user exclusion, reconnects, expiry, and typed game events. The Expo app is exported for web during the workspace build.

The client SDK suite covers async teardown, recovery errors, exclusion, storage failure, event subscriptions, and pending-player routing. Native interaction checks remain separate from these automated tests.
