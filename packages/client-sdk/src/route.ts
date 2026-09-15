import type { PartySnapshot } from "@backline/protocol";

/** Pending players must choose their name even when joining a running game. */
export function partyRoute(party: PartySnapshot | null, participantId: string | null): "/" | "/lobby" | "/game" {
  const self = party?.participants.find((participant) => participant.id === participantId);
  if (!party || !self) return "/";
  return party.phase === "game" && self.status !== "pending" ? "/game" : "/lobby";
}
