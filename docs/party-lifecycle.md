# Party lifecycle

## Party state

A party has a four-character code, one host participant, a `lobby` or `game`
phase, a participant list, opaque game state, timestamps, and an optional
`emptySince` timestamp used by cleanup.

Codes use unambiguous uppercase characters (`A-Z` without `I` and `O`, plus
`2-9`) and are generated with cryptographically secure randomness.

## Participant states

| State | Name | Connected | Meaning |
| --- | --- | --- | --- |
| `pending` | `null` | yes | Created or joined, but has not chosen a name |
| `joined` | set | yes | Fully joined and currently connected |
| `disconnected` | set | no | Fully joined previously and may resume |

Pending participants deliberately have no name. Clients can render a stable
placeholder using the participant ID while waiting for `party:set-name`.

Names are normalized with Unicode NFKC, trimmed, and have internal whitespace
collapsed. They must contain 1–24 characters and be unique within the party
using a case-insensitive comparison.

## Creation and joining

Creating a party makes the caller its host and adds that participant as pending.
Joining by code also adds a pending participant. Both operations issue a raw
resume token once in a `PartySession`; only its SHA-256 hash is stored by the
server.

A socket may have only one active membership. Repeating create, join, or resume
on the same connected socket returns `BAD_REQUEST`.

The default join policy is `lobby-only`, so new users cannot join after the
game starts. A game may opt into `allow-during-game`; those users still enter as
pending and move to the game after choosing a name.

## Starting a game

Only the host may call `party:start-game`, and the host must first choose a
name. If any pending participants remain, the normal request fails with
`PENDING_PARTICIPANTS`.

The host can repeat the request with `excludePending: true`. The server removes
all pending participants, invalidates their sessions, notifies them with
`REMOVED_FROM_PARTY`, initializes the game state, and changes the phase to
`game`.

There is no automatic host transfer. A disconnected host retains the host role
and can recover it by resuming.

## Disconnect and resume

A named participant who disconnects remains in the party with status
`disconnected`. Reconnecting with the party ID and raw resume token restores the
same participant ID, name, and host role, then publishes an updated snapshot.

Pending participants are removed immediately on disconnect and cannot resume.
This keeps abandoned, unnamed lobby slots from accumulating.

When a participant resumes while an older socket for that identity is still
attached, the server disconnects the older socket. Resume tokens are bearer
credentials: clients must keep them private and servers should only be exposed
over TLS outside local development.

## Cleanup

When the last connected participant leaves, the server records `emptySince`.
The cleanup scheduler deletes the party after the configured idle timeout. A
resume before the deadline clears `emptySince`.

Defaults:

- idle timeout: 60 minutes;
- cleanup scan interval: 60 seconds.

Changing the timeout does not end a party while anyone remains connected. Game
phase does not affect cleanup eligibility.
