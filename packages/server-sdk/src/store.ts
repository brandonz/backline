import { PartySchema, type Party } from "@backline/protocol";
import { z } from "zod";
import { PartyCodeConflictError } from "./errors.js";

export const StoredPartySchema = PartySchema.extend({
  resumeTokenHashes: z.record(z.string().uuid(), z.string().regex(/^[a-f0-9]{64}$/))
});
export type StoredParty = z.infer<typeof StoredPartySchema>;

export interface PartyStore {
  create(party: StoredParty): Promise<void>;
  getById(partyId: string): Promise<StoredParty | null>;
  getByCode(code: string): Promise<StoredParty | null>;
  save(party: StoredParty): Promise<void>;
  delete(partyId: string): Promise<void>;
  listEmptyBefore(timestamp: number): Promise<StoredParty[]>;
}

function clone(party: StoredParty): StoredParty {
  return structuredClone(party);
}

export class InMemoryPartyStore implements PartyStore {
  private readonly byId = new Map<string, StoredParty>();
  private readonly partyIdByCode = new Map<string, string>();

  public async create(party: StoredParty): Promise<void> {
    if (this.partyIdByCode.has(party.code)) {
      throw new PartyCodeConflictError();
    }
    this.byId.set(party.id, clone(party));
    this.partyIdByCode.set(party.code, party.id);
  }

  public async getById(partyId: string): Promise<StoredParty | null> {
    const party = this.byId.get(partyId);
    return party ? clone(party) : null;
  }

  public async getByCode(code: string): Promise<StoredParty | null> {
    const partyId = this.partyIdByCode.get(code);
    return partyId ? this.getById(partyId) : null;
  }

  public async save(party: StoredParty): Promise<void> {
    if (!this.byId.has(party.id)) {
      throw new Error(`Cannot save unknown party ${party.id}.`);
    }
    this.byId.set(party.id, clone(party));
  }

  public async delete(partyId: string): Promise<void> {
    const party = this.byId.get(partyId);
    if (!party) {
      return;
    }
    this.byId.delete(partyId);
    this.partyIdByCode.delete(party.code);
  }

  public async listEmptyBefore(timestamp: number): Promise<StoredParty[]> {
    return [...this.byId.values()]
      .filter((party) => party.emptySince !== null && party.emptySince <= timestamp)
      .map(clone);
  }
}

/** The subset of Redis commands used by RedisPartyStore (compatible with ioredis). */
export interface RedisClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ...args: string[]): Promise<string | null>;
  del(...keys: string[]): Promise<number>;
  zadd(key: string, score: string, member: string): Promise<number>;
  zrem(key: string, member: string): Promise<number>;
  zrangebyscore(key: string, min: string, max: string): Promise<string[]>;
  mget(...keys: string[]): Promise<(string | null)[]>;
}

/**
 * Redis-backed persistence. It uses an empty-party sorted set so the same
 * cleanup loop works for memory and Redis stores. Multi-instance deployments
 * also need a distributed Socket.IO adapter and lock strategy.
 */
export class RedisPartyStore implements PartyStore {
  private readonly prefix: string;

  public constructor(
    private readonly redis: RedisClient,
    prefix = "backline"
  ) {
    this.prefix = prefix;
  }

  public async create(party: StoredParty): Promise<void> {
    const reserved = await this.redis.set(this.codeKey(party.code), party.id, "NX");
    if (reserved !== "OK") {
      throw new PartyCodeConflictError();
    }
    try {
      await this.writeParty(party);
    } catch (error) {
      await this.redis.del(this.codeKey(party.code));
      throw error;
    }
  }

  public async getById(partyId: string): Promise<StoredParty | null> {
    const value = await this.redis.get(this.partyKey(partyId));
    return value ? StoredPartySchema.parse(JSON.parse(value)) : null;
  }

  public async getByCode(code: string): Promise<StoredParty | null> {
    const partyId = await this.redis.get(this.codeKey(code));
    return partyId ? this.getById(partyId) : null;
  }

  public async save(party: StoredParty): Promise<void> {
    await this.writeParty(party);
  }

  public async delete(partyId: string): Promise<void> {
    const party = await this.getById(partyId);
    if (!party) {
      return;
    }
    await this.redis.del(this.partyKey(party.id), this.codeKey(party.code));
    await this.redis.zrem(this.emptyPartyIndexKey(), party.id);
  }

  public async listEmptyBefore(timestamp: number): Promise<StoredParty[]> {
    const partyIds = await this.redis.zrangebyscore(this.emptyPartyIndexKey(), "-inf", String(timestamp));
    if (partyIds.length === 0) {
      return [];
    }
    const values = await this.redis.mget(...partyIds.map((partyId) => this.partyKey(partyId)));
    return values.flatMap((value) => (value ? [StoredPartySchema.parse(JSON.parse(value))] : []));
  }

  private async writeParty(party: StoredParty): Promise<void> {
    await this.redis.set(this.partyKey(party.id), JSON.stringify(party));
    if (party.emptySince === null) {
      await this.redis.zrem(this.emptyPartyIndexKey(), party.id);
    } else {
      await this.redis.zadd(this.emptyPartyIndexKey(), String(party.emptySince), party.id);
    }
  }

  private partyKey(partyId: string): string {
    return `${this.prefix}:party:${partyId}`;
  }

  private codeKey(code: string): string {
    return `${this.prefix}:party-code:${code}`;
  }

  private emptyPartyIndexKey(): string {
    return `${this.prefix}:empty-parties`;
  }
}

export function toPartySnapshot(party: StoredParty): Party {
  const { resumeTokenHashes: _resumeTokenHashes, ...snapshot } = party;
  return structuredClone(snapshot);
}
