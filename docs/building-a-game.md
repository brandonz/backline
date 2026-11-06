# Building a game

A Backline fork should model its game as typed, validated messages that update
one public party state. Keep lobby behavior in the framework and keep game rules
in the game definition and screen.

## 1. Define the game state and messages

Create types shared by the server and client. A dedicated workspace package is
useful once the contract grows:

```ts
export interface TriviaState {
  round: number;
  prompt: string | null;
  scores: Record<string, number>;
  lastAnswerLength?: number;
}

export type TriviaEvents = {
  "answer:submit": { answer: string };
  "round:result": { correctParticipantIds: string[] };
};
```

These types help at compile time. The server must still define Zod schemas for
every inbound event because client data is untrusted.

## 2. Replace the server game definition

Edit `apps/server/src/game.ts`:

```ts
import { z } from "zod";
import { defineGame } from "@backline/server-sdk";
import type { TriviaState } from "@your-game/contracts";

export const game = defineGame({
  createInitialState: ({ party }): TriviaState => ({
    round: 1,
    prompt: null,
    scores: Object.fromEntries(party.participants.map((p) => [p.id, 0]))
  }),
  eventSchemas: {
    "answer:submit": z.object({ answer: z.string().trim().min(1).max(100) })
  },
  handlers: {
    "answer:submit": async ({ party, participant, updateGameState }, payload) => {
      const state = party.gameState as TriviaState;
      // Apply authorization and game rules, then replace the state.
      updateGameState({ ...state, lastAnswerLength: payload.answer.length });
    }
  }
});
```

Handlers run only for connected, named participants after the party enters the
game phase. Framework membership authorization is already applied; role- or
turn-specific authorization is the game's responsibility.

Prefer replacing state with fresh objects instead of mutating the context
snapshot. Keep state serializable and free of secrets. Use
`broadcastGameEvent` for transient notifications; use game state for facts a
reconnecting client must recover.

## 3. Replace the game screen

Edit `apps/client/src/game/GameScreen.tsx`. Read the authoritative snapshot
through `useParty<TriviaEvents>()`, cast or validate `party.gameState` to the
shared state type, and send commands with `sendGameEvent`.

The screen should account for:

- `party:state` replacing the snapshot after a command;
- disconnected participants remaining in the participant list;
- resumed clients receiving current state but not past transient events;
- rejected commands resolving `sendGameEvent` to `false` and setting `lastError`.

## 4. Test the rules

Add server SDK integration tests that connect real Socket.IO clients and prove:

- valid messages update state;
- malformed messages return `INVALID_GAME_EVENT`;
- participant and host permissions are enforced;
- reconnecting obtains enough state to continue;
- fast sequences and simultaneous players have deterministic results.

Add component tests for the game screen and browser E2E coverage for its main
flow. If native-only behavior is introduced, extend the platform smoke tests.

## Design guidance

Backline is best suited to an authoritative server model: clients send intent,
handlers validate it and update state, and clients render snapshots. Avoid
letting clients submit entire authoritative state objects.

Use event names scoped by feature (`round:start`, `answer:submit`) and small
payloads. Place information needed after reconnection in `gameState`; reserve
broadcast events for animation cues, notifications, and other ephemeral output.
