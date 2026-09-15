# Operations and deployment

## Server configuration

`apps/server/.env` is loaded automatically when present. Configuration is
validated at startup.

| Variable | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test`, or `production` |
| `HOST` | `0.0.0.0` | Listen address |
| `PORT` | `3001` | HTTP and Socket.IO port |
| `CORS_ORIGIN` | `*` | Allowed Fastify and Socket.IO origin |
| `REDIS_URL` | unset | Enables the Redis store |
| `PARTY_IDLE_TTL_MS` | `3600000` | Empty-party lifetime in milliseconds |
| `CLEANUP_INTERVAL_MS` | `60000` | Cleanup scan interval in milliseconds |
| `LOG_LEVEL` | `info` | Fastify/Pino log level |

Set `CORS_ORIGIN` to the deployed web-client origin rather than `*` in a
production deployment. The current configuration accepts one origin string; a
multi-origin policy requires a small server-app change.

## Build and run

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @backline/server-app start
```

The server listens for HTTP and Socket.IO on the same port. Configure the
platform health check to `GET /health`. The process handles `SIGINT` and
`SIGTERM`, stops cleanup, closes Socket.IO and Fastify, and then closes Redis.

Build the static web client with:

```bash
EXPO_PUBLIC_SERVER_URL=https://party.example.com \
  pnpm --filter @backline/client-app build
```

The exported site is generated under `apps/client/dist`. The iOS and Android
apps use the same Expo source but require the normal Expo/EAS native build and
signing workflow.

## Persistence choices

The in-memory store is appropriate for development, tests, and disposable
single-process deployments. A restart deletes every party.

Set `REDIS_URL` when parties should survive ordinary process restarts. Redis
stores the server-side token hashes, never the raw resume tokens.

After an ungraceful process exit, records that were connected can remain marked
connected in Redis. The current server does not reconcile those stale flags on
startup, so such parties may not become cleanup candidates automatically. Add a
startup reconciliation or lease mechanism before relying on Redis for
crash-safe lifecycle management.

## Scaling constraints

Run one server instance with the supplied runtime. Redis alone is not sufficient
for horizontal scaling because:

- Socket.IO rooms and broadcasts are process-local;
- keyed mutation locks are process-local;
- presence and socket ownership are process-local;
- related Redis writes are not wrapped in distributed transactions.

A multi-instance deployment needs a Socket.IO Redis adapter, distributed or
atomic party mutation, and presence ownership or lease semantics. These changes
should preserve the `PartyStore` and protocol boundaries.

## Production checklist

- Terminate TLS and expose clients only through HTTPS/WSS.
- Restrict CORS to trusted web origins.
- Keep resume tokens out of logs and analytics.
- Add connection and event rate limits appropriate to the game.
- Add party-size and payload-size limits if the game can be publicly reached.
- Monitor process failures, `/health`, Socket.IO connection counts, cleanup
  errors, and Redis availability.
- Decide whether game state requires stronger durability than Redis's configured
  persistence policy.
- Validate all game events with bounded Zod schemas.
- Avoid secrets and private answers in shared `gameState`.
- Review abuse, moderation, and identity requirements for the audience.

## Compatibility

The repository is a source template and its packages are private. If packages
are published or clients and servers are deployed independently, introduce an
explicit protocol version and a backward-compatibility policy before evolving
event payloads or snapshots.
