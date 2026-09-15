import type {
  Ack,
  GameEventInput,
  PartyError,
  PartyResumeResult,
  PartySession,
  PartySnapshot
} from "@backline/protocol";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { io, type Socket } from "socket.io-client";

export { partyRoute } from "./route.js";

export interface PartyCredentials {
  partyId: string;
  participantId: string;
  resumeToken: string;
}

export interface SessionStorage {
  read(): Promise<PartyCredentials | null>;
  write(credentials: PartyCredentials): Promise<void>;
  clear(): Promise<void>;
}

export type ConnectionState = "connecting" | "connected" | "disconnected";

export type GameEventMap = Record<string, unknown>;
export type TypedGameEvent<TEvents extends GameEventMap> = {
  [TEvent in keyof TEvents & string]: { type: TEvent; payload: TEvents[TEvent] };
}[keyof TEvents & string];

export interface PartyClient<TEvents extends GameEventMap = GameEventMap> {
  party: PartySnapshot | null;
  selfParticipantId: string | null;
  connectionState: ConnectionState;
  isRestoring: boolean;
  lastError: PartyError | null;
  lastGameEvent: TypedGameEvent<TEvents> | null;
  createParty(): Promise<boolean>;
  joinParty(code: string): Promise<boolean>;
  setName(name: string): Promise<boolean>;
  startGame(excludePending?: boolean): Promise<boolean>;
  sendGameEvent<TEvent extends keyof TEvents & string>(type: TEvent, payload: TEvents[TEvent]): Promise<boolean>;
  subscribeGameEvents(listener: (event: TypedGameEvent<TEvents>) => void): () => void;
  clearError(): void;
}

interface BacklineProviderProps {
  endpoint: string;
  storage: SessionStorage;
  children: ReactNode;
}

const PartyContext = createContext<PartyClient | null>(null);
const ACK_TIMEOUT_MS = 10_000;

export function BacklineProvider({ endpoint, storage, children }: BacklineProviderProps): React.JSX.Element {
  const socketRef = useRef<Socket | null>(null);
  const credentialsRef = useRef<PartyCredentials | null>(null);
  const gameListeners = useRef(new Set<(event: TypedGameEvent<GameEventMap>) => void>());
  const [party, setParty] = useState<PartySnapshot | null>(null);
  const [selfParticipantId, setSelfParticipantId] = useState<string | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>("connecting");
  const [isRestoring, setIsRestoring] = useState(true);
  const [lastError, setLastError] = useState<PartyError | null>(null);
  const [lastGameEvent, setLastGameEvent] = useState<GameEventInput | null>(null);

  const persistSession = useCallback(async (session: PartySession): Promise<void> => {
    const credentials: PartyCredentials = {
      partyId: session.partyId,
      participantId: session.participantId,
      resumeToken: session.resumeToken
    };
    credentialsRef.current = credentials;
    setSelfParticipantId(credentials.participantId);
    setParty(session.party);
    try {
      await storage.write(credentials);
    } catch {
      setLastError({ code: "INTERNAL_ERROR", message: "Party joined, but this device could not save the session for recovery." });
    }
  }, [storage]);

  const resetSession = useCallback(async (): Promise<void> => {
    credentialsRef.current = null;
    setSelfParticipantId(null);
    setParty(null);
    setLastGameEvent(null);
    try {
      await storage.clear();
    } catch {
      setLastError({ code: "INTERNAL_ERROR", message: "Could not clear the saved session on this device." });
    }
  }, [storage]);

  useEffect(() => {
    let active = true;
    const socket = io(endpoint, {
      autoConnect: false,
      transports: ["websocket", "polling"]
    });
    socketRef.current = socket;
    setIsRestoring(true);
    setConnectionState("connecting");

    const restore = async (): Promise<void> => {
      const credentials = credentialsRef.current;
      if (!credentials) {
        if (active) {
          setIsRestoring(false);
        }
        return;
      }
      try {
        const response = await emitAcknowledged<PartyResumeResult>(socket, "party:resume", {
          partyId: credentials.partyId,
          resumeToken: credentials.resumeToken
        });
        if (!active) return;
        if (response.ok) {
          setSelfParticipantId(response.data.participantId);
          setParty(response.data.party);
          setLastError(null);
        } else if (["PARTY_NOT_FOUND", "INVALID_RESUME_TOKEN", "NOT_IN_PARTY"].includes(response.error.code)) {
          await resetSession();
        } else {
          setLastError(response.error);
        }
      } catch {
        // A transport error is represented by connectionState; keep credentials
        // so the next socket reconnect can retry the session restore.
      } finally {
        if (active) {
          setIsRestoring(false);
        }
      }
    };

    const onConnect = (): void => {
      if (active) {
        setConnectionState("connected");
        setIsRestoring(true);
      }
      void restore();
    };
    const onDisconnect = (reason: string): void => {
      if (active) {
        setConnectionState("disconnected");
        if (reason === "io server disconnect" && !credentialsRef.current) socket.connect();
      }
    };
    const onConnectError = (): void => {
      if (active) {
        setConnectionState("disconnected");
        setIsRestoring(false);
      }
    };
    const onPartyState = (nextParty: PartySnapshot): void => {
      if (active) {
        setParty(nextParty);
      }
    };
    const onPartyError = (error: PartyError): void => {
      if (active) {
        setLastError(error);
        if (error.code === "REMOVED_FROM_PARTY") {
          void resetSession();
        }
      }
    };
    const onGameEvent = (event: GameEventInput): void => {
      if (active) {
        setLastGameEvent(event);
        for (const listener of gameListeners.current) listener({ type: event.type, payload: event.payload });
      }
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);
    socket.on("party:state", onPartyState);
    socket.on("party:error", onPartyError);
    socket.on("game:event", onGameEvent);

    void (async () => {
      try {
        const saved = await storage.read();
        if (!active) return;
        credentialsRef.current = saved;
        if (active && credentialsRef.current) {
          setSelfParticipantId(credentialsRef.current.participantId);
        }
      } catch {
        if (active) credentialsRef.current = null;
      } finally {
        if (active) socket.connect();
      }
    })();

    return () => {
      active = false;
      socket.removeAllListeners();
      socket.disconnect();
      if (socketRef.current === socket) {
        socketRef.current = null;
      }
    };
  }, [endpoint, resetSession, storage]);

  const request = useCallback(async <T,>(event: string, payload: unknown): Promise<T | null> => {
    const socket = socketRef.current;
    if (!socket?.connected) {
      socket?.connect();
      setLastError({ code: "INTERNAL_ERROR", message: "Connection unavailable." });
      return null;
    }
    try {
      const response = await emitAcknowledged<T>(socket, event, payload);
      if (!response.ok) {
        setLastError(response.error);
        return null;
      }
      setLastError(null);
      return response.data;
    } catch {
      setLastError({ code: "INTERNAL_ERROR", message: "Connection unavailable." });
      return null;
    }
  }, []);

  const createParty = useCallback(async (): Promise<boolean> => {
    const session = await request<PartySession>("party:create", {});
    if (!session) {
      return false;
    }
    await persistSession(session);
    return true;
  }, [persistSession, request]);

  const joinParty = useCallback(async (code: string): Promise<boolean> => {
    const session = await request<PartySession>("party:join", { code: code.trim().toUpperCase() });
    if (!session) {
      return false;
    }
    await persistSession(session);
    return true;
  }, [persistSession, request]);

  const setName = useCallback(async (name: string): Promise<boolean> => {
    const nextParty = await request<PartySnapshot>("party:set-name", { name });
    if (!nextParty) {
      return false;
    }
    setParty(nextParty);
    return true;
  }, [request]);

  const startGame = useCallback(async (excludePending = false): Promise<boolean> => {
    const nextParty = await request<PartySnapshot>("party:start-game", { excludePending });
    if (!nextParty) {
      return false;
    }
    setParty(nextParty);
    return true;
  }, [request]);

  const sendGameEvent = useCallback(async (type: string, payload: unknown): Promise<boolean> => {
    const acknowledged = await request<unknown>("game:event", { type, payload });
    return acknowledged !== null;
  }, [request]);

  const subscribeGameEvents = useCallback((listener: (event: TypedGameEvent<GameEventMap>) => void): (() => void) => {
    gameListeners.current.add(listener);
    return () => { gameListeners.current.delete(listener); };
  }, []);

  const value = useMemo<PartyClient>(() => ({
    party,
    selfParticipantId,
    connectionState,
    isRestoring,
    lastError,
    lastGameEvent: lastGameEvent
      ? { type: lastGameEvent.type, payload: lastGameEvent.payload }
      : null,
    createParty,
    joinParty,
    setName,
    startGame,
    sendGameEvent,
    subscribeGameEvents,
    clearError: () => setLastError(null)
  }), [
    connectionState,
    createParty,
    isRestoring,
    joinParty,
    lastError,
    lastGameEvent,
    party,
    selfParticipantId,
    sendGameEvent,
    subscribeGameEvents,
    setName,
    startGame
  ]);

  return <PartyContext.Provider value={value}>{children}</PartyContext.Provider>;
}

export function useParty<TEvents extends GameEventMap = GameEventMap>(): PartyClient<TEvents> {
  const value = useContext(PartyContext);
  if (!value) {
    throw new Error("useParty must be used within BacklineProvider.");
  }
  return value as PartyClient<TEvents>;
}

function emitAcknowledged<T>(socket: Socket, event: string, payload: unknown): Promise<Ack<T>> {
  return new Promise((resolve, reject) => {
    socket.timeout(ACK_TIMEOUT_MS).emit(event, payload, (error: Error | null, response: Ack<T>) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(response);
    });
  });
}
