# Testing

## Workspace validation

Run the complete static and automated suite from the repository root:

```bash
pnpm lint
pnpm check
pnpm test
```

`pnpm lint` runs ESLint with zero warnings allowed. `pnpm check` builds the workspace and type-checks each package. `pnpm test`
builds first, then runs the server and client SDK Vitest suites.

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

The current repository does not include an automated browser, iOS simulator, or
Android emulator E2E harness. Validate release candidates manually on all three
targets using the lifecycle in [Getting started](getting-started.md), including
two simultaneous clients and a reload/relaunch after naming.

When adding automated E2E coverage, start the real backend with a short isolated
idle timeout, then cover:

- web with Playwright and two independent browser contexts;
- iOS and Android with an Expo-compatible native runner;
- create, join, pending state, names, host start, exclusion, reconnect, and a
  representative game event;
- cleanup through a deterministic backend integration test rather than a
  one-hour UI wait.

Native E2E depends on Xcode for iOS and the Android SDK/emulator for Android.
Unavailable platforms should be reported as environment limitations rather than
passing tests.

## Testing a game fork

Framework tests prove lifecycle behavior, not the rules of a fork. Add tests at
the server game-definition boundary for every command and authorization rule.
Then add client component tests for state rendering and at least one E2E path
covering multiple participants and reconnection.
