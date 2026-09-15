# Socket protocol

All realtime communication uses the default Socket.IO namespace. Client inputs
are validated with the exported Zod schemas from `@backline/protocol` before
the server performs any mutation.

## Acknowledgements

Every client event takes an acknowledgement callback and returns one of:

```ts
type Ack<T> =
  | { ok: true; data: T }
  | { ok: false; error: PartyError };
```

Failures are also emitted to that socket as `party:error`. Clients may use the
acknowledgement for the immediate operation and the emitted event for global
error presentation.

## Client-to-server events

| Event | Payload | Successful data | Rules |
| --- | --- | --- | --- |
| `party:create` | `{}` | `PartySession` | Creates a party and pending host |
| `party:join` | `{ code }` | `PartySession` | Code is four supported characters |
| `party:resume` | `{ partyId, resumeToken }` | `PartyResumeResult` | Only named participants can resume |
| `party:set-name` | `{ name }` | `PartySnapshot` | Name is normalized and must be unique |
| `party:start-game` | `{ excludePending? }` | `PartySnapshot` | Host-only; pending users block by default |
| `game:event` | `{ type, payload }` | `undefined` | Joined participant in game phase only |

`PartySession` contains `party`, `participantId`, and `resumeToken`.
`PartyResumeResult` contains `party` and `participantId`; resuming does not
rotate or reissue the token.

## Server-to-client events

| Event | Payload | Purpose |
| --- | --- | --- |
| `party:state` | `PartySnapshot` | Authoritative membership, phase, and game state |
| `party:error` | `PartyError` | Lifecycle or validation failure for one socket |
| `game:event` | `{ type, payload }` | Transient game message selected by a handler |

The server emits `party:state` after relevant party mutations. Consumers should
replace their local snapshot rather than attempt to patch it.

## Public models

```ts
interface Participant {
  id: string;
  name: string | null;
  status: "pending" | "joined" | "disconnected";
  connected: boolean;
  createdAt: number;
  updatedAt: number;
}

interface PartySnapshot {
  id: string;
  code: string;
  hostParticipantId: string;
  phase: "lobby" | "game";
  participants: Participant[];
  gameState: unknown;
  createdAt: number;
  updatedAt: number;
  emptySince: number | null;
}
```

IDs are UUIDs and timestamps are Unix milliseconds.

## Error codes

| Code | Meaning |
| --- | --- |
| `BAD_REQUEST` | Malformed input or an invalid operation sequence |
| `PARTY_NOT_FOUND` | Party ID or code does not exist |
| `PARTY_ALREADY_STARTED` | Action requires the lobby phase |
| `PARTY_NOT_JOINABLE` | Current game join policy rejects the join |
| `INVALID_RESUME_TOKEN` | Token does not match the participant record |
| `NOT_IN_PARTY` | Socket has no valid party membership |
| `NOT_HOST` | Operation requires the host |
| `PENDING_PARTICIPANTS` | Start requires explicit pending-user exclusion |
| `NAME_TAKEN` | Normalized name conflicts with another participant |
| `INVALID_GAME_EVENT` | Type is unknown or payload fails its game schema |
| `GAME_NOT_STARTED` | Game events require the game phase |
| `REMOVED_FROM_PARTY` | Host excluded this pending participant |
| `INTERNAL_ERROR` | Unexpected server failure |

Applications should branch on `code`; `message` is suitable for logs and basic
display but is not a stable programmatic contract.

## Importing the contract

```ts
import {
  ClientEventSchemas,
  ServerEventSchemas,
  type PartySnapshot,
  type PartySession
} from "@backline/protocol";
```

Use the schemas at any additional transport boundary and in protocol tests. The
included SDKs already bind these contracts to their Socket.IO listeners.
