# Client SDK and template app

`@backline/client-sdk` provides a React context around a typed Socket.IO client.
It manages the connection, party snapshot, current participant, action
acknowledgements, error state, and session recovery.

## Provider setup

```tsx
import { BacklineProvider } from "@backline/client-sdk";

<BacklineProvider endpoint="https://party.example.com" storage={sessionStorage}>
  <App />
</BacklineProvider>
```

The storage adapter has asynchronous `read`, `write`, and `clear` methods for a
`PartyCredentials` value:

```ts
interface PartyCredentials {
  partyId: string;
  participantId: string;
  resumeToken: string;
}
```

The template app uses Expo SecureStore on iOS and Android and `localStorage` on
web under `backline.party-session.v1`. Malformed stored values are removed.

## Hook API

```tsx
const {
  party,
  selfParticipantId,
  connectionState,
  isRestoring,
  lastError,
  lastGameEvent,
  createParty,
  joinParty,
  setName,
  startGame,
  sendGameEvent,
  subscribeGameEvents,
  clearError
} = useParty<GameEvents>();
```

Actions resolve to `true` on success and `false` when an acknowledgement fails,
the server rejects the request, or the 10-second acknowledgement timeout
expires. Details are stored in `lastError`; call `clearError()` after the UI has
handled it.

`connectionState` is `connecting`, `connected`, or `disconnected`.
`isRestoring` remains true while initial storage loading and resume are pending,
which lets routing avoid flashing the start screen.

## Session recovery

Create and join responses are persisted automatically. On every Socket.IO
connection, the provider resumes stored credentials before treating the session
as ready.

Credentials are cleared when the server reports a permanent resume failure:
`PARTY_NOT_FOUND`, `INVALID_RESUME_TOKEN`, or `NOT_IN_PARTY`. Transient failures
keep the credentials so a later connection can try again. `REMOVED_FROM_PARTY`
also resets the local session.

A successful party action remains successful if the local storage write fails;
the SDK reports that persistence problem through `lastError`. This prevents a
client-side storage fault from pretending the server mutation did not happen.

## Typed game events

Declare a client-side event map:

```ts
type GameEvents = {
  answer: { answer: string };
  "answer-received": { participantId: string; round: number };
};

const backline = useParty<GameEvents>();
await backline.sendGameEvent("answer", { answer: "Blue" });

useEffect(
  () => backline.subscribeGameEvents((event) => {
    if (event.type === "answer-received") {
      console.log(event.payload.participantId);
    }
  }),
  [backline.subscribeGameEvents]
);
```

The generic supplies compile-time types. The server's Zod game schemas remain
the runtime authority. Use `subscribeGameEvents` for streams; `lastGameEvent`
is only a convenience and rapid events can replace it between renders.

## Template routes

The Expo Router layout uses `partyRoute(party, selfParticipantId)`:

- no active session routes to `/`;
- lobby phase or a pending current participant routes to `/lobby`;
- game phase with a named current participant routes to `/game`.

The start route creates or joins a party. The lobby shows connected, pending,
and disconnected participants; accepts a name; and gives the host the start
control with pending-user confirmation. The game route renders
`src/game/GameScreen.tsx`, the file intended for replacement.

There is currently no explicit leave-party API. Closing or disconnecting the
client applies the lifecycle rules in [Party lifecycle](party-lifecycle.md).
