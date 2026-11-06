# Native E2E (Maestro)

Maestro flows drive a Release build of `apps/client` on an iOS simulator or
Android emulator against a real local Backline server.

| Flow | Covers |
| --- | --- |
| `maestro/create-party.yaml` | Create a party, pending state, claim a name, host starts the game |
| `maestro/resume-party.yaml` | Name, kill the app, relaunch, land back in the same lobby |
| `maestro/join-party.yaml` | Join by code as a second participant, see the host, name, follow the host into the game |

`run.mjs` starts the server on port 3001 with a short idle TTL, runs the flows in
that order, and for the join flow hosts a party from Node
(`scripts/host-party.mjs`) so one device is enough. The helper starts the game as
soon as the guest has joined. Reports, screenshots and logs land in
`e2e/artifacts/<platform>/<flow>/`.

## Prerequisites

- Node 22 and `pnpm install` at the repo root
- [Maestro](https://docs.maestro.dev/getting-started/installing-maestro):
  `curl -fsSL https://get.maestro.mobile.dev | bash` (needs Java 17+)
- iOS: macOS with Xcode 26 or later (the React Native version here needs Swift 6.2) and an iOS simulator runtime
- Android: Android Studio (SDK, an emulator image and JDK 17)

## iOS simulator (Mac)

```bash
pnpm e2e:build:ios   # boots an iPhone simulator if none is booted, builds, installs
pnpm e2e:ios
```

To use a specific simulator, build with `E2E_IOS_DEVICE=<UDID> pnpm e2e:build:ios`
and run with `pnpm e2e:ios --udid <UDID>`. The first
build runs `pod install` and takes several minutes; later builds are faster.

## Android emulator

Start an emulator from Android Studio (Device Manager), then:

```bash
pnpm e2e:build:android   # builds a release APK and installs it on the emulator
pnpm e2e:android
```

The ABI defaults to the host architecture (`arm64-v8a` on Apple Silicon,
`x86_64` elsewhere); override with `E2E_ANDROID_ABI`. The emulator reaches the
server at `10.0.2.2`. The build script enables cleartext HTTP in the generated
manifest because the local server is plain HTTP; that change never touches
committed config.

E2E builds use `APP_ENV=development` (see [Operations](../docs/operations.md)),
so they install as "Backline (Dev)" with the `.dev` id suffix and may use the
plain-HTTP local server. Preview and production configs require HTTPS.

## Options

| Variable | Default | Purpose |
| --- | --- | --- |
| `E2E_SERVER_PORT` | `3001` | Server port, baked into the build and used by `run.mjs` |
| `EXPO_PUBLIC_SERVER_URL` | emulator/simulator loopback | Override the server URL baked into the build |
| `APP_ID` | `com.backline.app.dev` | Bundle id / package the flows launch |
| `MAESTRO_BIN` | `maestro` | Path to the Maestro CLI |

Extra arguments after the platform go to `maestro test`, for example
`pnpm e2e:ios --udid <UDID>`.

Rebuild after changing client code: the flows run the embedded JS bundle, not
Metro.

## CI

`.github/workflows/e2e.yml` runs Android on an `ubuntu-latest` KVM emulator for
pull requests that touch the app, and iOS on `macos-26` for pushes to `main` and
manual runs (Actions → E2E → Run workflow). Artifacts are uploaded on failure
and success.

## Writing flows

- Select elements by `testID` (`id:` in Maestro). The ids in use are listed in
  the flows; keep them stable when restyling screens.
- Start every flow with `subflows/launch-fresh.yaml`. It clears app data and,
  on iOS, the keychain where `expo-secure-store` keeps the resume token.
- Values that change per run, like a party code, come in through `-e` from
  `run.mjs` rather than being hardcoded.
