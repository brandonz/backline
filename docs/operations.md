# Operations and deployment

## Environments

The client and server each have a development and a production configuration,
and the client also has a preview variant for internal test builds.

| | Development | Preview | Production |
| --- | --- | --- | --- |
| Client `APP_ENV` | `development` | `preview` | `production` |
| App name | Backline (Dev) | Backline (Preview) | Backline |
| Bundle id / package | `com.backline.app.dev` | `com.backline.app.preview` | `com.backline.app` |
| URL scheme | `backline-dev` | `backline-preview` | `backline` |
| `EXPO_PUBLIC_SERVER_URL` | optional, defaults to localhost | required, `https://` | required, `https://` |
| Server `NODE_ENV` | `development` | `production` | `production` |
| Server `CORS_ORIGIN` | `*` allowed | explicit allowlist | explicit allowlist |

The distinct bundle ids let development, preview, and production builds be
installed side by side. Branding lives in the constants at the top of
`apps/client/app.config.ts`; forks change `APP_NAME`, `APP_SLUG`, and
`BUNDLE_ID` there (and the bundle id in the `eas.json` submit profile). `app.config.ts` refuses to load when `APP_ENV` is not
`development` and `EXPO_PUBLIC_SERVER_URL` is not an HTTPS URL, so a store build
cannot ship pointing at localhost.

Example env files:

- `apps/server/.env.example` and `apps/server/.env.production.example`
- `apps/client/.env.example`, `apps/client/.env.preview.example`, and
  `apps/client/.env.production.example`

`.env` and `.env.*` files are git-ignored; only the `*.example` files are
committed.

### Native builds with EAS

`apps/client/eas.json` defines three build profiles that set `APP_ENV` and use
the matching EAS environment:

- `development`: development client, internal distribution, iOS simulator build;
- `preview`: internal distribution, Android APK;
- `production`: store build with a remotely managed, auto-incremented build
  number.

Set `EXPO_PUBLIC_SERVER_URL` for the `preview` and `production` EAS
environments with `eas env:create`. Use plain-text or sensitive visibility, not
secret: the CLI reads the config locally before queuing a build and cannot see
secret values, and `EXPO_PUBLIC_` values end up in the app bundle anyway. Then
build from `apps/client`:

```bash
eas build --profile preview --platform all
eas build --profile production --platform all
```

`eas submit` does not apply a build profile's `env`, so the `production`
submit profile in `eas.json` names the store bundle id and package explicitly.
Forks that change `BUNDLE_ID` must update it there too.

The `development` profile needs `expo-dev-client` installed before it can
produce a development build. Run `eas init` once to create the EAS project. It
cannot edit a dynamic config, so it prints the project id instead; paste that
into `EAS_PROJECT_ID` in `apps/client/app.config.ts`.

## Server configuration

`apps/server/.env` is loaded automatically when present. Configuration is
validated at startup.

| Variable | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test`, or `production` |
| `HOST` | `0.0.0.0` | Listen address |
| `PORT` | `3001` | HTTP and Socket.IO port |
| `CORS_ORIGIN` | `*` outside production | Comma-separated allowed web origins for Fastify and Socket.IO |
| `REDIS_URL` | unset | Enables the Redis store |
| `PARTY_IDLE_TTL_MS` | `3600000` | Empty-party lifetime in milliseconds |
| `CLEANUP_INTERVAL_MS` | `60000` | Cleanup scan interval in milliseconds |
| `LOG_LEVEL` | `info` | Fastify/Pino log level |

With `NODE_ENV=production`, the server refuses to start unless `CORS_ORIGIN`
lists explicit origins, for example
`CORS_ORIGIN=https://party.example.com,https://www.party.example.com`. `*` is
accepted only in development and test. Each origin must be `scheme://host[:port]`
with no path or trailing slash. CORS only governs browsers: native apps send no
`Origin` header and are not affected by the allowlist.

## Build and run

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @backline/server-app start
```

Or build the production container image from the repository root:

```bash
docker build -t backline-server .
docker run -p 3001:3001 \
  -e CORS_ORIGIN=https://party.example.com \
  -e REDIS_URL=redis://redis.internal:6379 \
  backline-server
```

The image sets `NODE_ENV=production`, runs as the unprivileged `node` user,
contains only production dependencies, and has a `HEALTHCHECK` on `/health`. To
try it locally with Redis, run `docker compose --profile server up --build`.

The server listens for HTTP and Socket.IO on the same port. Configure the
platform health check to `GET /health`. The process handles `SIGINT` and
`SIGTERM`, stops cleanup, closes Socket.IO and Fastify, and then closes Redis.

Build the static web client with:

```bash
APP_ENV=production EXPO_PUBLIC_SERVER_URL=https://party.example.com \
  pnpm --filter @backline/client-app build
```

The exported site is generated under `apps/client/dist`. The iOS and Android
apps use the same Expo source and are built with the EAS profiles described in
[Native builds with EAS](#native-builds-with-eas).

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
