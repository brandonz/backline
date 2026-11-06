import { partyRoute, useParty } from "@backline/client-sdk";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import { AppScreen } from "../ui/AppScreen";
import { ParticipantRow } from "../ui/ParticipantRow";
import { color } from "../ui/theme";

/**
 * Replace this component in a fork. useParty exposes party state and
 * sendGameEvent for game-specific UI without coupling Backline to game rules.
 */
export default function GameScreen(): React.JSX.Element {
  const router = useRouter();
  const { party, selfParticipantId, isRestoring } = useParty();

  useEffect(() => {
    if (isRestoring) return;
    const route = partyRoute(party, selfParticipantId);
    if (route !== "/game") router.replace(route);
  }, [party, selfParticipantId, isRestoring, router]);

  if (!party) {
    return <AppScreen />;
  }

  return (
    <AppScreen contentStyle={styles.screen}>
      <Text accessibilityRole="header" style={styles.title} testID="game-screen">Party</Text>
      <View style={styles.participants}>
        {party.participants.map((participant) => <ParticipantRow key={participant.id} participant={participant} />)}
      </View>
      <View style={styles.placeholder}>
        <Text style={styles.placeholderText}>Game screen</Text>
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  screen: {
    paddingTop: 34
  },
  title: {
    color: color.text,
    fontSize: 52,
    lineHeight: 58,
    fontWeight: "800",
    letterSpacing: -2,
    marginBottom: 34
  },
  participants: {
    gap: 0,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#2B353F"
  },
  placeholder: {
    flex: 1,
    minHeight: 280,
    marginTop: 28,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#2B353F",
    backgroundColor: "rgba(16, 22, 27, 0.82)"
  },
  placeholderText: {
    color: color.muted,
    fontSize: 26,
    fontWeight: "700",
    letterSpacing: -0.4
  }
});
