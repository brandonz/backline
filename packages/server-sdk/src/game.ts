import type { Participant, Party } from "@backline/protocol";
import { z } from "zod";

export type JoinPolicy = "lobby-only" | "allow-during-game";

export interface GameContext {
  readonly party: Party;
  readonly participant: Participant;
  updateGameState(nextState: unknown): void;
  broadcastGameEvent(type: string, payload: unknown): void;
}

export type GameEventHandler = (context: GameContext, payload: unknown) => void | Promise<void>;
export type GameEventSchemas = Record<string, z.ZodTypeAny>;

type TypedHandlers<TSchemas extends GameEventSchemas> = {
  [TEvent in keyof TSchemas]?: (
    context: GameContext,
    payload: z.infer<TSchemas[TEvent]>
  ) => void | Promise<void>;
};

export interface GameDefinition {
  readonly createInitialState: (context: { party: Party }) => unknown;
  readonly eventSchemas: GameEventSchemas;
  readonly handlers: Record<string, GameEventHandler | undefined>;
  readonly joinPolicy: JoinPolicy;
}

export interface DefineGameOptions<TSchemas extends GameEventSchemas> {
  createInitialState?: (context: { party: Party }) => unknown;
  eventSchemas?: TSchemas;
  handlers?: TypedHandlers<TSchemas>;
  joinPolicy?: JoinPolicy;
}

/**
 * Defines the intentionally small game extension point. Backline owns the
 * party lifecycle; a fork owns its game state and its validated game events.
 */
export function defineGame<TSchemas extends GameEventSchemas = Record<never, never>>(
  options: DefineGameOptions<TSchemas> = {}
): GameDefinition {
  return {
    createInitialState: options.createInitialState ?? (() => ({})),
    eventSchemas: options.eventSchemas ?? {},
    handlers: (options.handlers ?? {}) as Record<string, GameEventHandler | undefined>,
    joinPolicy: options.joinPolicy ?? "lobby-only"
  };
}
