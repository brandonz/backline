import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { InMemoryPartyStore, toPartySnapshot, type StoredParty } from "../src/store.js";

function partyFixture(emptySince: number | null = null): StoredParty {
  const participantId = randomUUID();
  return {
    id: randomUUID(),
    code: "7H3K",
    hostParticipantId: participantId,
    phase: "lobby",
    participants: [
      {
        id: participantId,
        name: "Alex",
        status: "joined",
        connected: emptySince === null,
        createdAt: 1,
        updatedAt: 1
      }
    ],
    gameState: { round: 1 },
    createdAt: 1,
    updatedAt: 1,
    emptySince,
    resumeTokenHashes: { [participantId]: "a".repeat(64) }
  };
}

describe("InMemoryPartyStore", () => {
  it("isolates stored state and does not expose resume-token hashes in snapshots", async () => {
    const store = new InMemoryPartyStore();
    const party = partyFixture();
    await store.create(party);

    party.participants[0]!.name = "Changed after write";
    const loaded = await store.getByCode("7H3K");

    expect(loaded?.participants[0]?.name).toBe("Alex");
    expect(toPartySnapshot(loaded!)).not.toHaveProperty("resumeTokenHashes");
    const snapshot = toPartySnapshot(loaded!);
    snapshot.participants[0]!.name = "Changed snapshot";
    (snapshot.gameState as { round: number }).round = 2;
    expect(loaded?.participants[0]?.name).toBe("Alex");
    expect(loaded?.gameState).toEqual({ round: 1 });
  });

  it("finds only parties that have been empty since the cutoff", async () => {
    const store = new InMemoryPartyStore();
    const oldParty = partyFixture(10);
    const recentParty = partyFixture(20);
    recentParty.code = "8J4L";
    await store.create(oldParty);
    await store.create(recentParty);

    const expired = await store.listEmptyBefore(15);

    expect(expired).toHaveLength(1);
    expect(expired[0]?.id).toBe(oldParty.id);
  });
});
