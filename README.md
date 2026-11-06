# Backline

Backline is a TypeScript foundation for party games. It provides the reusable
work needed to create a party, join by a four-character code, choose names,
start a session, reconnect, and exchange game-specific events. Forks supply the
game rules and game UI.

The repository contains:

- a Fastify and Socket.IO backend;
- an Expo Router client for iOS, Android, and web;
- shared, Zod-validated protocol contracts;
- server and React client SDKs for game implementations;
- in-memory and Redis party stores;
- unit and Socket.IO integration tests.

## Quick start

Requirements: Node.js 22 or newer and pnpm 10.34.4.

```bash
pnpm install
cp apps/server/.env.example apps/server/.env
cp apps/client/.env.example apps/client/.env
pnpm dev
```

This starts the API and Socket.IO server on `http://127.0.0.1:3001` and opens
the Expo development server. Use `pnpm dev:server` to run only the backend or
`pnpm --filter @backline/client-app web` to run only the web client.

For a physical phone, set `EXPO_PUBLIC_SERVER_URL` to the computer's LAN URL.
Android emulators default to `http://10.0.2.2:3001`; other targets default to
`http://127.0.0.1:3001` when the variable is absent. Preview and production
builds, EAS profiles, and the server Docker image are described in
[Operations](docs/operations.md#environments).

## Documentation

- [Platform architecture](docs/architecture.md)
- [Getting started](docs/getting-started.md)
- [Party lifecycle](docs/party-lifecycle.md)
- [Socket protocol](docs/protocol.md)
- [Server SDK and stores](docs/server-sdk.md)
- [Client SDK and template app](docs/client-sdk.md)
- [Building a game](docs/building-a-game.md)
- [Operations and deployment](docs/operations.md)
- [Testing](docs/testing.md)

## Repository map

```text
apps/
  client/       Expo Router application for iOS, Android, and web
  server/       Deployable Fastify and Socket.IO server
packages/
  protocol/     Shared schemas, payloads, snapshots, and event maps
  server-sdk/   Party runtime, game extension API, and storage adapters
  client-sdk/   React provider, hooks, session recovery, and typed events
docs/           Platform documentation
```

## Common commands

```bash
pnpm dev          # run server and Expo development processes
pnpm dev:server   # run only the backend
pnpm build        # build every package and export the web client
pnpm lint         # lint the workspace with ESLint
pnpm check        # build and type-check the workspace
pnpm test         # build and run unit/integration tests
```

Backline's packages are currently private workspace packages. The intended
workflow is to fork this repository, replace the placeholder game module and
screen, and deploy the resulting application.
