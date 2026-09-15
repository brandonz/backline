import {
  GameEventInputSchema,
  PARTY_CODE_ALPHABET,
  PartyCreateInputSchema,
  PartyJoinInputSchema,
  PartyResumeInputSchema,
  PartySetNameInputSchema,
  PartyStartGameInputSchema,
  type Ack,
  type Participant,
  type Party,
  type PartyError,
  type PartyJoinInput,
  type PartyResumeInput,
  type PartyResumeResult,
  type PartySession,
  type PartySnapshot
} from "@backline/protocol";
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import type { Server, Socket } from "socket.io";
import { z } from "zod";
import { BacklineError, PartyCodeConflictError, toPartyError } from "./errors.js";
import { defineGame, type GameDefinition } from "./game.js";
import { KeyedMutex } from "./mutex.js";
import { InMemoryPartyStore, toPartySnapshot, type PartyStore, type StoredParty } from "./store.js";

interface Session {
  partyId: string;
  participantId: string;
}

type Acknowledge = (response: Ack<unknown>) => void;

export interface BacklineServerOptions {
  io: Server;
  store?: PartyStore;
  game?: GameDefinition;
  partyIdleTtlMs?: number;
  cleanupIntervalMs?: number;
  now?: () => number;
  onError?: (error: unknown) => void;
}

export interface BacklineServer {
  stop(): void;
  runCleanup(): Promise<number>;
}

const DEFAULT_PARTY_IDLE_TTL_MS = 60 * 60 * 1000;
const DEFAULT_CLEANUP_INTERVAL_MS = 60 * 1000;
const MAX_CODE_GENERATION_ATTEMPTS = 20;

/**
 * Registers the party protocol on an existing Socket.IO server. The returned
 * instance owns cleanup scheduling but intentionally does not own HTTP or
 * Socket.IO lifecycle, so hosts can compose it with any Node web framework.
 */
export function createBacklineServer(options: BacklineServerOptions): BacklineServer {
  return new BacklineServerRuntime(options);
}

class BacklineServerRuntime implements BacklineServer {
  private readonly store: PartyStore;
  private readonly game: GameDefinition;
  private readonly partyIdleTtlMs: number;
  private readonly cleanupIntervalMs: number;
  private readonly now: () => number;
  private readonly partyLocks = new KeyedMutex();
  private readonly socketLocks = new KeyedMutex();
  private readonly sessions = new Map<string, Session>();
  private readonly sockets = new Map<string, Socket>();
  private readonly participantSocketIds = new Map<string, string>();
  private cleanupTimer: ReturnType<typeof setInterval> | undefined;

  public constructor(private readonly options: BacklineServerOptions) {
    this.store = options.store ?? new InMemoryPartyStore();
    this.game = options.game ?? defineGame();
    this.partyIdleTtlMs = options.partyIdleTtlMs ?? DEFAULT_PARTY_IDLE_TTL_MS;
    this.cleanupIntervalMs = options.cleanupIntervalMs ?? DEFAULT_CLEANUP_INTERVAL_MS;
    this.now = options.now ?? Date.now;

    options.io.on("connection", (socket) => this.registerSocket(socket));
    this.cleanupTimer = setInterval(() => {
      void this.runCleanup().catch((error: unknown) => this.reportError(error));
    }, this.cleanupIntervalMs);
    this.cleanupTimer.unref?.();
  }

  public stop(): void {
    if (this.cleanupTimer !== undefined) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = undefined;
    }
  }

  public async runCleanup(): Promise<number> {
    const cutoff = this.now() - this.partyIdleTtlMs;
    const candidates = await this.store.listEmptyBefore(cutoff);
    let deleted = 0;

    for (const candidate of candidates) {
      const removed = await this.partyLocks.run(candidate.id, async () => {
        const party = await this.store.getById(candidate.id);
        if (!party || party.emptySince === null || party.emptySince > cutoff || this.hasConnectedParticipant(party)) {
          return false;
        }
        await this.store.delete(party.id);
        return true;
      });
      if (removed) {
        deleted += 1;
      }
    }
    return deleted;
  }

  private registerSocket(socket: Socket): void {
    this.sockets.set(socket.id, socket);

    socket.on("party:create", (payload: unknown, ack?: Acknowledge) => {
      void this.execute(socket, ack, () => PartyCreateInputSchema.parse(payload), () => this.createParty(socket));
    });
    socket.on("party:join", (payload: unknown, ack?: Acknowledge) => {
      void this.execute(socket, ack, () => PartyJoinInputSchema.parse(payload), (input) => this.joinParty(socket, input));
    });
    socket.on("party:resume", (payload: unknown, ack?: Acknowledge) => {
      void this.execute(socket, ack, () => PartyResumeInputSchema.parse(payload), (input) => this.resumeParty(socket, input));
    });
    socket.on("party:set-name", (payload: unknown, ack?: Acknowledge) => {
      void this.execute(socket, ack, () => PartySetNameInputSchema.parse(payload), (input) => this.setName(socket, input.name));
    });
    socket.on("party:start-game", (payload: unknown, ack?: Acknowledge) => {
      void this.execute(socket, ack, () => PartyStartGameInputSchema.parse(payload), (input) =>
        this.startGame(socket, input.excludePending)
      );
    });
    socket.on("game:event", (payload: unknown, ack?: Acknowledge) => {
      void this.execute(socket, ack, () => GameEventInputSchema.parse(payload), (input) =>
        this.handleGameEvent(socket, input.type, input.payload)
      );
    });
    socket.on("disconnect", () => {
      void this.socketLocks.run(socket.id, () => this.disconnect(socket))
        .catch((error: unknown) => this.reportError(error));
    });
  }

  private async execute<T>(
    socket: Socket,
    ack: Acknowledge | undefined,
    parse: () => T,
    operation: (input: T) => Promise<unknown>
  ): Promise<void> {
    await this.socketLocks.run(socket.id, async () => {
      if (!socket.connected) return;
      try {
        const result = await operation(parse());
        if (typeof ack === "function") ack({ ok: true, data: result });
      } catch (error) {
        const partyError = error instanceof z.ZodError
          ? { code: "BAD_REQUEST" as const, message: "The request payload is invalid." }
          : toPartyError(error);
        if (!(error instanceof z.ZodError) && !(error instanceof BacklineError)) this.reportError(error);
        socket.emit("party:error", partyError);
        if (typeof ack === "function") ack({ ok: false, error: partyError });
      }
    });
  }

  private reportError(error: unknown): void {
    if (this.options.onError) this.options.onError(error);
    else console.error("Backline background operation failed", error);
  }

  private requireUnattached(socket: Socket): void {
    if (this.sessions.has(socket.id)) {
      throw new BacklineError("BAD_REQUEST", "This connection already belongs to a party.");
    }
  }

  private async createParty(socket: Socket): Promise<PartySession> {
    this.requireUnattached(socket);
    const participantId = randomUUID();
    const resumeToken = randomBytes(32).toString("base64url");
    const resumeTokenHash = hashToken(resumeToken);
    const now = this.now();
    let party: StoredParty | undefined;

    for (let attempt = 0; attempt < MAX_CODE_GENERATION_ATTEMPTS; attempt += 1) {
      const candidate: StoredParty = {
        id: randomUUID(),
        code: generatePartyCode(),
        hostParticipantId: participantId,
        phase: "lobby",
        participants: [createPendingParticipant(participantId, now)],
        gameState: {},
        createdAt: now,
        updatedAt: now,
        emptySince: null,
        resumeTokenHashes: { [participantId]: resumeTokenHash }
      };
      try {
        await this.store.create(candidate);
        party = candidate;
        break;
      } catch (error) {
        if (!(error instanceof PartyCodeConflictError)) {
          throw error;
        }
      }
    }

    if (!party) {
      throw new BacklineError("INTERNAL_ERROR", "Unable to reserve a party code. Please try again.");
    }

    await this.attachSocket(socket, party.id, participantId);
    this.publishParty(party);
    return this.createSession(party, participantId, resumeToken);
  }

  private async joinParty(socket: Socket, input: PartyJoinInput): Promise<PartySession> {
    this.requireUnattached(socket);
    const found = await this.store.getByCode(input.code);
    if (!found) {
      throw new BacklineError("PARTY_NOT_FOUND", "That party code was not found.");
    }

    const participantId = randomUUID();
    const resumeToken = randomBytes(32).toString("base64url");
    const now = this.now();
    const party = await this.partyLocks.run(found.id, async () => {
      const current = await this.requireParty(found.id);
      if (current.phase === "game" && this.game.joinPolicy !== "allow-during-game") {
        throw new BacklineError("PARTY_NOT_JOINABLE", "This party is already in a game.");
      }
      current.participants.push(createPendingParticipant(participantId, now));
      current.resumeTokenHashes[participantId] = hashToken(resumeToken);
      current.emptySince = null;
      current.updatedAt = now;
      await this.store.save(current);
      return current;
    });

    await this.attachSocket(socket, party.id, participantId);
    this.publishParty(party);
    return this.createSession(party, participantId, resumeToken);
  }

  private async resumeParty(socket: Socket, input: PartyResumeInput): Promise<PartyResumeResult> {
    this.requireUnattached(socket);
    const result = await this.partyLocks.run(input.partyId, async () => {
      const current = await this.requireParty(input.partyId);
      const tokenHash = hashToken(input.resumeToken);
      const participantId = this.findParticipantForToken(current, tokenHash);
      if (!participantId) {
        throw new BacklineError("INVALID_RESUME_TOKEN", "The saved party session is invalid.");
      }
      const participant = this.requireParticipant(current, participantId);
      if (participant.status === "pending") {
        throw new BacklineError("INVALID_RESUME_TOKEN", "The saved party session is no longer active.");
      }
      const now = this.now();
      participant.connected = true;
      participant.status = "joined";
      participant.updatedAt = now;
      current.emptySince = null;
      current.updatedAt = now;
      await this.store.save(current);
      return { party: current, participantId };
    });

    await this.attachSocket(socket, result.party.id, result.participantId);
    this.publishParty(result.party);
    return {
      partyId: result.party.id,
      code: result.party.code,
      participantId: result.participantId,
      party: toPartySnapshot(result.party)
    };
  }

  private async setName(socket: Socket, rawName: string): Promise<PartySnapshot> {
    const session = this.requireSession(socket);
    const name = normalizeName(rawName);
    const party = await this.partyLocks.run(session.partyId, async () => {
      const current = await this.requireParty(session.partyId);
      const participant = this.requireParticipant(current, session.participantId);
      if (participant.status !== "pending") {
        throw new BacklineError("BAD_REQUEST", "A name has already been submitted for this participant.");
      }
      const normalizedCandidate = name.toLocaleLowerCase("en-US");
      const duplicate = current.participants.some(
        (other) => other.id !== participant.id && other.name?.toLocaleLowerCase("en-US") === normalizedCandidate
      );
      if (duplicate) {
        throw new BacklineError("NAME_TAKEN", "That name is already in use in this party.");
      }
      const now = this.now();
      participant.name = name;
      participant.status = "joined";
      participant.connected = true;
      participant.updatedAt = now;
      current.updatedAt = now;
      await this.store.save(current);
      return current;
    });
    this.publishParty(party);
    return toPartySnapshot(party);
  }

  private async startGame(socket: Socket, excludePending: boolean): Promise<PartySnapshot> {
    const session = this.requireSession(socket);
    const result = await this.partyLocks.run(session.partyId, async () => {
      const current = await this.requireParty(session.partyId);
      if (current.hostParticipantId !== session.participantId) {
        throw new BacklineError("NOT_HOST", "Only the party host can start the game.");
      }
      if (current.phase === "game") {
        throw new BacklineError("PARTY_ALREADY_STARTED", "This party has already started.");
      }
      const host = this.requireParticipant(current, session.participantId);
      if (host.status !== "joined") {
        throw new BacklineError("BAD_REQUEST", "The host must submit a name before starting the game.");
      }
      const pendingParticipantIds = current.participants
        .filter((participant) => participant.status === "pending")
        .map((participant) => participant.id);
      if (pendingParticipantIds.length > 0 && !excludePending) {
        throw new BacklineError("PENDING_PARTICIPANTS", "Confirm starting without pending users first.");
      }
      if (excludePending) {
        current.participants = current.participants.filter((participant) => participant.status !== "pending");
        for (const participantId of pendingParticipantIds) {
          delete current.resumeTokenHashes[participantId];
        }
      }
      const now = this.now();
      current.phase = "game";
      current.gameState = this.game.createInitialState({ party: toPartySnapshot(current) });
      current.updatedAt = now;
      await this.store.save(current);
      return { party: current, pendingParticipantIds };
    });

    for (const participantId of result.pendingParticipantIds) {
      this.removeParticipantSocket(result.party.id, participantId);
    }
    this.publishParty(result.party);
    return toPartySnapshot(result.party);
  }

  private async handleGameEvent(socket: Socket, type: string, payload: unknown): Promise<void> {
    const session = this.requireSession(socket);
    await this.partyLocks.run(session.partyId, async () => {
      const current = await this.requireParty(session.partyId);
      if (current.phase !== "game") {
        throw new BacklineError("GAME_NOT_STARTED", "The game has not started yet.");
      }
      const participant = this.requireParticipant(current, session.participantId);
      if (participant.status !== "joined" || !participant.connected) {
        throw new BacklineError("NOT_IN_PARTY", "Only joined participants can send game events.");
      }
      const schema = this.game.eventSchemas[type];
      const handler = this.game.handlers[type];
      if (!schema || !handler) {
        throw new BacklineError("INVALID_GAME_EVENT", "That game event is not supported.");
      }
      const parsedPayload = schema.safeParse(payload);
      if (!parsedPayload.success) {
        throw new BacklineError("INVALID_GAME_EVENT", "The game event payload is invalid.");
      }

      const broadcasts: Array<{ type: string; payload: unknown }> = [];
      const snapshot = toPartySnapshot(current);
      await handler(
        {
          party: snapshot,
          participant: structuredClone(participant),
          updateGameState: (nextState) => {
            current.gameState = nextState;
          },
          broadcastGameEvent: (eventType, eventPayload) => {
            broadcasts.push({ type: eventType, payload: eventPayload });
          }
        },
        parsedPayload.data
      );
      current.updatedAt = this.now();
      await this.store.save(current);
      for (const event of broadcasts) {
        this.options.io.to(current.id).emit("game:event", event);
      }
      this.publishParty(current);
    });
  }

  private async disconnect(socket: Socket): Promise<void> {
    const session = this.sessions.get(socket.id);
    this.sessions.delete(socket.id);
    this.sockets.delete(socket.id);
    if (!session) {
      return;
    }
    const participantKey = this.participantKey(session.partyId, session.participantId);
    if (this.participantSocketIds.get(participantKey) !== socket.id) {
      return;
    }
    this.participantSocketIds.delete(participantKey);

    const party = await this.partyLocks.run(session.partyId, async () => {
      const current = await this.store.getById(session.partyId);
      if (!current) {
        return null;
      }
      const participant = current.participants.find((item) => item.id === session.participantId);
      if (!participant) {
        return current;
      }
      const now = this.now();
      if (participant.status === "pending") {
        current.participants = current.participants.filter((item) => item.id !== participant.id);
        delete current.resumeTokenHashes[participant.id];
      } else {
        participant.connected = false;
        participant.status = "disconnected";
        participant.updatedAt = now;
      }
      current.emptySince = this.hasConnectedParticipant(current) ? null : now;
      current.updatedAt = now;
      await this.store.save(current);
      return current;
    });
    if (party) {
      this.publishParty(party);
    }
  }

  private async attachSocket(socket: Socket, partyId: string, participantId: string): Promise<void> {
    const key = this.participantKey(partyId, participantId);
    const previousSocketId = this.participantSocketIds.get(key);
    if (previousSocketId && previousSocketId !== socket.id) {
      const previousSocket = this.sockets.get(previousSocketId);
      this.sessions.delete(previousSocketId);
      this.sockets.delete(previousSocketId);
      previousSocket?.disconnect(true);
    }
    this.sessions.set(socket.id, { partyId, participantId });
    this.sockets.set(socket.id, socket);
    this.participantSocketIds.set(key, socket.id);
    if (socket.connected) await socket.join(partyId);
  }

  private removeParticipantSocket(partyId: string, participantId: string): void {
    const key = this.participantKey(partyId, participantId);
    const socketId = this.participantSocketIds.get(key);
    if (!socketId) {
      return;
    }
    this.participantSocketIds.delete(key);
    this.sessions.delete(socketId);
    const socket = this.sockets.get(socketId);
    this.sockets.delete(socketId);
    socket?.emit("party:error", {
      code: "REMOVED_FROM_PARTY",
      message: "The host started the game without pending users."
    } satisfies PartyError);
    socket?.disconnect(true);
  }

  private publishParty(party: StoredParty): void {
    this.options.io.to(party.id).emit("party:state", toPartySnapshot(party));
  }

  private createSession(party: StoredParty, participantId: string, resumeToken: string): PartySession {
    return {
      partyId: party.id,
      code: party.code,
      participantId,
      resumeToken,
      party: toPartySnapshot(party)
    };
  }

  private requireSession(socket: Socket): Session {
    const session = this.sessions.get(socket.id);
    if (!session) {
      throw new BacklineError("NOT_IN_PARTY", "Join or resume a party first.");
    }
    return session;
  }

  private async requireParty(partyId: string): Promise<StoredParty> {
    const party = await this.store.getById(partyId);
    if (!party) {
      throw new BacklineError("PARTY_NOT_FOUND", "That party no longer exists.");
    }
    return party;
  }

  private requireParticipant(party: StoredParty, participantId: string): Participant {
    const participant = party.participants.find((item) => item.id === participantId);
    if (!participant) {
      throw new BacklineError("NOT_IN_PARTY", "You are not a member of this party.");
    }
    return participant;
  }

  private findParticipantForToken(party: StoredParty, candidateHash: string): string | null {
    for (const [participantId, storedHash] of Object.entries(party.resumeTokenHashes)) {
      if (safeHashEquals(storedHash, candidateHash)) {
        return participantId;
      }
    }
    return null;
  }

  private hasConnectedParticipant(party: StoredParty): boolean {
    return party.participants.some((participant) => participant.connected);
  }

  private participantKey(partyId: string, participantId: string): string {
    return `${partyId}:${participantId}`;
  }
}

function createPendingParticipant(id: string, now: number): Participant {
  return {
    id,
    name: null,
    status: "pending",
    connected: true,
    createdAt: now,
    updatedAt: now
  };
}

function generatePartyCode(): string {
  return Array.from({ length: 4 }, () => PARTY_CODE_ALPHABET[randomInt(PARTY_CODE_ALPHABET.length)]).join("");
}

function normalizeName(value: string): string {
  const normalized = value.normalize("NFKC").trim().replace(/\s+/g, " ");
  if (normalized.length < 1 || normalized.length > 24) {
    throw new BacklineError("BAD_REQUEST", "Names must be between 1 and 24 characters.");
  }
  return normalized;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function safeHashEquals(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, "hex");
  const rightBuffer = Buffer.from(right, "hex");
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}
