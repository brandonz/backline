# Testing

## Workspace validation

Run the complete static and automated suite from the repository root:

```bash
pnpm lint
pnpm check
pnpm test
```

`pnpm lint` runs ESLint with zero warnings allowed. `pnpm check` builds the
workspace and type-checks each package. `pnpm test` builds first, then runs the
server-app environment tests and the server and client SDK Vitest suites.

## Server coverage

The server SDK suite contains unit and real Socket.IO integration tests for:

- in-memory store isolation and cleanup lookup;
- token-hash removal from public snapshots;
- create, join, pending-name visibility, and name submission;
- host authorization and pending-user exclusion;
- disconnect, resume, identity retention, and cleanup;
- payload validation and game-event routing;
- snapshot isolation from game handler mutation;
- concurrent lifecycle requests and disconnect races;
- surfacing unexpected foreground and background failures.

Run it alone:

```bash
pnpm --filter @backline/server-sdk test
```

The integration suite opens a loopback TCP port. Sandboxed CI environments must
permit local listening.

## Client SDK coverage

The React test-renderer suite covers:

- unmounting during asynchronous storage reads;
- transient and permanent resume failures;
- pending-user exclusion and socket reconnection;
- session-storage write failure behavior;
- burst game-event delivery and unsubscription;
- routing for late joins during a game.

Run it alone:

```bash
pnpm --filter @backline/client-sdk test
```

## End-to-end validation

Native E2E uses [Maestro](https://docs.maestro.dev) flows in `e2e/maestro`,
driven by `e2e/run.mjs` against a real server with a short idle timeout. They
cover create, pending state, naming, host start, join by code with a second
participant, and resume after relaunch. See [`e2e/README.md`](../e2e/README.md)
for setup.

```bash
pnpm e2e:build:ios && pnpm e2e:ios          # macOS with Xcode 26+
pnpm e2e:build:android && pnpm e2e:android  # with an emulator running
```

CI runs Android on pull requests and iOS on `main` and on demand
(`.github/workflows/e2e.yml`).

Not yet automated: web (Playwright with two browser contexts), the
start-with-pending-participants confirmation, and a representative game event.
Cleanup belongs in a deterministic backend integration test rather than a
one-hour UI wait. Validate those manually on release candidates using the
lifecycle in [Getting started](getting-started.md).

Native E2E depends on Xcode 26 or later for iOS and the Android SDK/emulator for Android.
Unavailable platforms should be reported as environment limitations rather than
passing tests.

## Testing a game fork

Framework tests prove lifecycle behavior, not the rules of a fork. Add tests at
the server game-definition boundary for every command and authorization rule.
Then add client component tests for state rendering and at least one E2E path
covering multiple participants and reconnection.
