---
name: add-game-event
description: Add or change a game event in a Backline game (server schema and handler, client send/receive, and tests). Use when implementing game rules or game screen interactions.
---

# Add a game event

Game events are the only extension point a fork needs for gameplay. Read
`docs/building-a-game.md` and `docs/protocol.md` first.

## 1. Server: schema and handler

In `apps/server/src/game.ts`, add a zod schema under `eventSchemas` and a
handler under `handlers` with the same key. Use feature-scoped names such as
`round:start` or `answer:submit`.

```ts
interface MyState {
  answers: Record<string, string>;
}

export const game = defineGame({
  createInitialState: (): MyState => ({ answers: {} }),
  eventSchemas: {
    "answer:submit": z.object({ answer: z.string().trim().min(1).max(100) })
  },
  handlers: {
    "answer:submit": ({ party, participant, updateGameState, broadcastGameEvent }, payload) => {
      const state = party.gameState as MyState;
      // Check role or turn authorization here; the framework only checks membership.
      updateGameState({ ...state, answers: { ...state.answers, [participant.id]: payload.answer } });
      broadcastGameEvent("answer:received", { participantId: participant.id });
    }
  }
});
```

Rules:

- Every inbound event needs a schema. Unknown or malformed events are rejected
  with `INVALID_GAME_EVENT`.
- Replace state with a new object; do not mutate `party.gameState`.
- Put anything a reconnecting client needs into game state. Use
  `broadcastGameEvent` only for transient cues (animations, toasts).
- Keep state serializable and free of secrets.

## 2. Client: send and render

In `apps/client/src/game/GameScreen.tsx`, use `useParty<MyEvents>()` from
`@backline/client-sdk`. Send with `sendGameEvent(type, payload)`, render from
`party.gameState`, and handle rejected commands: `sendGameEvent` never throws;
it resolves to `false` and sets `lastError`.

Share the state and event types between server and client. Once they grow,
move them into a workspace package (for example `packages/game-contracts`).

## 3. Tests

Add Socket.IO integration tests that connect real clients and prove: a valid
event updates state, a malformed one returns `INVALID_GAME_EVENT`, permission
rules hold, and a reconnecting client gets enough state to continue. Follow the
patterns in `packages/server-sdk/test/integration.test.ts`.

## 4. Verify

Run the `verify` skill (`pnpm lint && pnpm check && pnpm test`). If the change
is visible in the UI, use the `run-app` skill to exercise it in a browser.
