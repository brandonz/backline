import type { PartyCredentials, SessionStorage } from "@backline/client-sdk";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const STORAGE_KEY = "backline.party-session.v1";

function parseCredentials(value: string | null): PartyCredentials | null {
  if (!value) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed === "object" && parsed !== null) {
      const candidate = parsed as Record<string, unknown>;
      if (
        typeof candidate.partyId === "string" &&
        typeof candidate.participantId === "string" &&
        typeof candidate.resumeToken === "string"
      ) {
        return {
          partyId: candidate.partyId,
          participantId: candidate.participantId,
          resumeToken: candidate.resumeToken
        };
      }
    }
  } catch {
    // Clear malformed data below instead of preventing a fresh session.
  }
  return null;
}

export const partySessionStorage: SessionStorage = {
  async read(): Promise<PartyCredentials | null> {
    const raw = Platform.OS === "web"
      ? globalThis.localStorage?.getItem(STORAGE_KEY) ?? null
      : await SecureStore.getItemAsync(STORAGE_KEY);
    const credentials = parseCredentials(raw);
    if (!credentials) {
      await this.clear();
    }
    return credentials;
  },
  async write(credentials: PartyCredentials): Promise<void> {
    const value = JSON.stringify(credentials);
    if (Platform.OS === "web") {
      globalThis.localStorage?.setItem(STORAGE_KEY, value);
      return;
    }
    await SecureStore.setItemAsync(STORAGE_KEY, value);
  },
  async clear(): Promise<void> {
    if (Platform.OS === "web") {
      globalThis.localStorage?.removeItem(STORAGE_KEY);
      return;
    }
    await SecureStore.deleteItemAsync(STORAGE_KEY);
  }
};
