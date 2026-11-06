---
name: run-app
description: Start the Backline server and web client, check health, and drive a party lifecycle to confirm a change works in the running app.
---

# Run Backline locally

## Server

```bash
[ -f apps/server/.env ] || cp apps/server/.env.example apps/server/.env
pnpm dev:server
```

Run it in the background, then confirm it is up:

```bash
curl -s http://127.0.0.1:3001/health   # {"status":"ok"}
```

`pnpm dev:server` rebuilds `protocol` and `server-sdk` before starting, so SDK
changes are picked up. For a short party lifetime while testing cleanup, start
with `PARTY_IDLE_TTL_MS=5000 CLEANUP_INTERVAL_MS=1000 pnpm dev:server`.

## Web client

```bash
pnpm --filter @backline/protocol build
pnpm --filter @backline/client-sdk build
[ -f apps/client/.env ] || cp apps/client/.env.example apps/client/.env
pnpm --filter @backline/client-app web
```

Expo serves the web app on http://localhost:8081. Drive it with Playwright
using two separate browser contexts so each has its own stored session.
Playwright is not a repo dependency: cloud sessions have it preinstalled
globally, so run the driver script from outside the repo or install it locally.

1. Context A: tap **Start Party** and read the four-character code.
2. Context B: enter the code and tap **Join Party**. A should show B as pending.
3. Name both participants. Host (A) starts the game.
4. Reload B. It should resume with the same identity.

Take screenshots at each step when reporting results.

## Native

iOS simulators and Android emulators are not available in Linux cloud sessions.
Run `pnpm dev` on a Mac and press `i` or `a` in the Expo terminal. If native
verification was needed but not possible, say so explicitly.

## Cleanup

Stop the background server and Expo processes when finished.
