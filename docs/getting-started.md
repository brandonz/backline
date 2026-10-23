# Getting started

## Prerequisites

- Node.js 22 or newer
- pnpm 10.34.4
- for native development, the platform prerequisites required by Expo
- optionally Docker for the Redis development profile

Install dependencies from the repository root:

```bash
pnpm install
```

## Configure the applications

Create local environment files:

```bash
cp apps/server/.env.example apps/server/.env
cp apps/client/.env.example apps/client/.env
```

The defaults use the in-memory store and port 3001. The client falls back to
`http://127.0.0.1:3001` (or `http://10.0.2.2:3001` on the Android emulator).
For a physical device, set the client URL to the computer's reachable LAN
address, for example:

```dotenv
EXPO_PUBLIC_SERVER_URL=http://192.168.1.20:3001
```

The phone and development computer must be able to reach each other. Preview
and production builds require an HTTPS URL; see
[Environments](operations.md#environments).

## Run locally

Run both apps:

```bash
pnpm dev
```

Or run them independently:

```bash
pnpm dev:server
pnpm --filter @backline/client-app dev
```

The Expo terminal offers iOS, Android, and web launch options. To start web
directly:

```bash
pnpm --filter @backline/client-app web
```

Check the backend without Socket.IO:

```bash
curl http://127.0.0.1:3001/health
```

The response is `{"status":"ok"}`.

## Try the complete lifecycle

1. Open two client instances.
2. Select **Start Party** in the first and note its code.
3. Enter the code and select **Join Party** in the second.
4. Before the second client chooses a name, the first sees it as pending.
5. Choose unique names on both clients.
6. Start the game from the host client.
7. Reload one named client; its stored resume token restores the same identity.

If a pending user is present, the host must explicitly confirm that the user
will be excluded before the game starts.

## Develop with Redis

Start the optional Compose profile:

```bash
docker compose --profile redis up -d
```

Then set this in `apps/server/.env`:

```dotenv
REDIS_URL=redis://127.0.0.1:6379
```

Redis persists party records across ordinary server restarts, subject to the
reconnection limitation described in [Operations](operations.md).

## Validate the workspace

```bash
pnpm check
pnpm test
```

See [Testing](testing.md) for browser and native end-to-end commands.
