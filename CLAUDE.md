# Backline

Backline is a TypeScript foundation for real-time party games: create a party,
join by a four-character code, choose names, host starts, reconnect, and
exchange game events. Forks supply the game rules and the game screen.

## Commands

Run everything from the repository root. Node 22+ and pnpm 10.34.4 are required.

```bash
pnpm install --frozen-lockfile   # install (CI uses the same flag)
pnpm lint                        # ESLint across the workspace, zero warnings allowed
pnpm check                       # build every package, then tsc --noEmit everywhere
pnpm test                        # build, then run the Vitest suites
pnpm dev                         # server on :3001 plus the Expo dev server
pnpm dev:server                  # server only
pnpm --filter @backline/client-app web   # web client only
pnpm e2e:build:android && pnpm e2e:android  # Maestro flows on an emulator
```

Run a single suite with `pnpm --filter @backline/server-sdk test` or
`pnpm --filter @backline/client-sdk test`. Add `-t "<name>"` to filter.

Before calling work done, `pnpm lint`, `pnpm check`, and `pnpm test` must all
pass. CI (`.github/workflows/ci.yml`) runs the same three commands. Native
Maestro flows live in `e2e/` and run in `.github/workflows/e2e.yml` (Android on
PRs that touch the app, iOS on `main` and manual dispatch). See `e2e/README.md`.

## Layout

```text
apps/server/         Fastify + Socket.IO server. env.ts validates config with zod;
                     game.ts is the fork's game definition (a stub here).
apps/client/         Expo Router app (iOS, Android, web). app/ holds routes;
                     src/game/GameScreen.tsx is the fork's game screen.
packages/protocol/   Zod schemas, payloads, snapshots, and event maps shared by
                     both sides. The wire contract lives here.
packages/server-sdk/ Party runtime (server.ts), defineGame (game.ts), in-memory
                     and Redis stores (store.ts).
packages/client-sdk/ React provider, hooks, session recovery, typed events.
docs/                Platform docs. Read the relevant one before changing behavior.
```

Apps import the packages from their built `dist/`, so a package change is not
visible to an app or to the type-checker until that package is rebuilt.
`pnpm check` and `pnpm test` rebuild for you; when running an app or a single
package's tests directly, rebuild its dependencies with
`pnpm --filter <package> build` first.

## Framework boundary

The packages and the lobby/session flow are framework code. A game fork should
only need to touch:

- `apps/server/src/game.ts` (state, zod event schemas, handlers)
- `apps/client/src/game/GameScreen.tsx`
- branding constants at the top of `apps/client/app.config.ts`

If a game feature seems to require editing `packages/*`, prefer extending the
SDK with a general mechanism and document it in `docs/`. See
`docs/building-a-game.md`.

## Conventions

- ESM everywhere; relative imports in Node packages use the `.js` extension.
- `tsconfig.base.json` enables `strict`, `noUncheckedIndexedAccess`, and
  `exactOptionalPropertyTypes`. Satisfy them; do not loosen them.
- Every inbound socket payload is validated with zod. Client data is untrusted.
- Game state must be serializable and free of secrets. Resume tokens are stored
  only as hashes.
- Server SDK behavior changes get a real Socket.IO test in
  `packages/server-sdk/test/integration.test.ts` (it listens on loopback).
- Client SDK changes get a react-test-renderer test in
  `packages/client-sdk/test/`.
- Update the matching page in `docs/` when behavior, config, or the protocol
  changes.

## Environment

- Server config: `apps/server/.env` (copy from `.env.example`). See the table in
  `docs/operations.md`.
- Client config: `EXPO_PUBLIC_SERVER_URL` in `apps/client/.env`. Android
  emulators reach the host at `http://10.0.2.2:3001`.
- `APP_ENV` (development, preview, production) selects the client build
  config in `app.config.ts` and the EAS profile in `eas.json`. Non-dev builds
  need an https server URL; production servers refuse an unset or `*`
  `CORS_ORIGIN`. See `docs/operations.md`.
- Optional Redis: `docker compose --profile redis up -d`, then set `REDIS_URL`.
- Do not read or commit real `.env` files.

## Known gaps

iOS simulators cannot run in Linux cloud sessions; report unavailable platforms
as a limitation, never as a passing test.
