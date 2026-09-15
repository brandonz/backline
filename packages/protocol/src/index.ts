import { z } from "zod";

export const PARTY_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const PartyCodeSchema = z
  .string()
  .regex(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/, "Party code must be four unambiguous characters.");

export const ParticipantStatusSchema = z.enum(["pending", "joined", "disconnected"]);
export type ParticipantStatus = z.infer<typeof ParticipantStatusSchema>;

export const ParticipantSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(24).nullable(),
  status: ParticipantStatusSchema,
  connected: z.boolean(),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative()
});
export type Participant = z.infer<typeof ParticipantSchema>;

export const PartyPhaseSchema = z.enum(["lobby", "game"]);
export type PartyPhase = z.infer<typeof PartyPhaseSchema>;

export const PartySchema = z.object({
  id: z.string().uuid(),
  code: PartyCodeSchema,
  hostParticipantId: z.string().uuid(),
  phase: PartyPhaseSchema,
  participants: z.array(ParticipantSchema),
  gameState: z.unknown(),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
  emptySince: z.number().int().nonnegative().nullable()
});
export type Party = z.infer<typeof PartySchema>;

export const PartySnapshotSchema = PartySchema;
export type PartySnapshot = z.infer<typeof PartySnapshotSchema>;

export const PartyCreateInputSchema = z.object({}).strict();
export type PartyCreateInput = z.infer<typeof PartyCreateInputSchema>;

export const PartyJoinInputSchema = z.object({
  code: PartyCodeSchema
});
export type PartyJoinInput = z.infer<typeof PartyJoinInputSchema>;

export const PartyResumeInputSchema = z.object({
  partyId: z.string().uuid(),
  resumeToken: z.string().min(32).max(512)
});
export type PartyResumeInput = z.infer<typeof PartyResumeInputSchema>;

export const PartySetNameInputSchema = z.object({
  name: z.string().trim().min(1).max(24)
});
export type PartySetNameInput = z.infer<typeof PartySetNameInputSchema>;

export const PartyStartGameInputSchema = z.object({
  excludePending: z.boolean().optional().default(false)
});
export type PartyStartGameInput = z.infer<typeof PartyStartGameInputSchema>;

export const GameEventInputSchema = z.object({
  type: z.string().min(1).max(100),
  payload: z.unknown()
});
export type GameEventInput = z.infer<typeof GameEventInputSchema>;

export const PartyErrorCodeSchema = z.enum([
  "BAD_REQUEST",
  "PARTY_NOT_FOUND",
  "PARTY_ALREADY_STARTED",
  "PARTY_NOT_JOINABLE",
  "INVALID_RESUME_TOKEN",
  "NOT_IN_PARTY",
  "NOT_HOST",
  "PENDING_PARTICIPANTS",
  "NAME_TAKEN",
  "INVALID_GAME_EVENT",
  "GAME_NOT_STARTED",
  "REMOVED_FROM_PARTY",
  "INTERNAL_ERROR"
]);
export type PartyErrorCode = z.infer<typeof PartyErrorCodeSchema>;

export const PartyErrorSchema = z.object({
  code: PartyErrorCodeSchema,
  message: z.string()
});
export type PartyError = z.infer<typeof PartyErrorSchema>;

export const PartySessionSchema = z.object({
  partyId: z.string().uuid(),
  code: PartyCodeSchema,
  participantId: z.string().uuid(),
  resumeToken: z.string().min(32),
  party: PartySnapshotSchema
});
export type PartySession = z.infer<typeof PartySessionSchema>;

export const PartyResumeResultSchema = z.object({
  partyId: z.string().uuid(),
  code: PartyCodeSchema,
  participantId: z.string().uuid(),
  party: PartySnapshotSchema
});
export type PartyResumeResult = z.infer<typeof PartyResumeResultSchema>;

export const AckSuccessSchema = <T extends z.ZodTypeAny>(data: T) =>
  z.object({ ok: z.literal(true), data });
export const AckFailureSchema = z.object({ ok: z.literal(false), error: PartyErrorSchema });
export type Ack<T> = { ok: true; data: T } | { ok: false; error: PartyError };

export const ClientEventSchemas = {
  "party:create": PartyCreateInputSchema,
  "party:join": PartyJoinInputSchema,
  "party:resume": PartyResumeInputSchema,
  "party:set-name": PartySetNameInputSchema,
  "party:start-game": PartyStartGameInputSchema,
  "game:event": GameEventInputSchema
} as const;

export const ServerEventSchemas = {
  "party:state": PartySnapshotSchema,
  "party:error": PartyErrorSchema,
  "game:event": GameEventInputSchema
} as const;
