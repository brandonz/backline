import { BacklineProvider } from "@backline/client-sdk";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Platform } from "react-native";
import { partySessionStorage } from "../src/storage/session-storage";

const developmentEndpoint =
  Platform.OS === "android" ? "http://10.0.2.2:3001" : "http://127.0.0.1:3001";

const endpoint = process.env.EXPO_PUBLIC_SERVER_URL ?? developmentEndpoint;

export default function RootLayout(): React.JSX.Element {
  return (
    <BacklineProvider endpoint={endpoint} storage={partySessionStorage}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, animation: "fade" }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="lobby" />
        <Stack.Screen name="game" />
      </Stack>
    </BacklineProvider>
  );
}
