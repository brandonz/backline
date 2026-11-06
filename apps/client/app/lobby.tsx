import { partyRoute, useParty } from "@backline/client-sdk";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { AppScreen } from "../src/ui/AppScreen";
import { Button } from "../src/ui/Button";
import { InlineError } from "../src/ui/InlineError";
import { ParticipantRow } from "../src/ui/ParticipantRow";
import { StartConfirmationModal } from "../src/ui/StartConfirmationModal";
import { TextField } from "../src/ui/TextField";
import { color, radius } from "../src/ui/theme";

export default function LobbyScreen(): React.JSX.Element {
  const router = useRouter();
  const { party, selfParticipantId, isRestoring, lastError, setName, startGame } = useParty();
  const [name, setNameValue] = useState("");
  const [isSubmittingName, setIsSubmittingName] = useState(false);
  const [showStartConfirmation, setShowStartConfirmation] = useState(false);

  useEffect(() => {
    if (isRestoring) return;
    const route = partyRoute(party, selfParticipantId);
    if (route !== "/lobby") router.replace(route);
  }, [party, selfParticipantId, isRestoring, router]);

  const self = useMemo(
    () => party?.participants.find((participant) => participant.id === selfParticipantId) ?? null,
    [party, selfParticipantId]
  );
  const isHost = party?.hostParticipantId === selfParticipantId;
  const hasPendingParticipants = party?.participants.some((participant) => participant.status === "pending") ?? false;

  if (!party || !self) {
    return <AppScreen />;
  }

  const submitName = async (): Promise<void> => {
    setIsSubmittingName(true);
    const didSetName = await setName(name);
    setIsSubmittingName(false);
    if (didSetName) {
      setNameValue("");
    }
  };

  const pressStart = async (): Promise<void> => {
    if (hasPendingParticipants) {
      setShowStartConfirmation(true);
      return;
    }
    await startGame();
  };

  const confirmStart = async (): Promise<void> => {
    setShowStartConfirmation(false);
    await startGame(true);
  };

  return (
    <AppScreen contentStyle={styles.screen}>
      <View style={styles.top}>
        <Text accessibilityRole="header" style={styles.title} testID="lobby-screen">Lobby</Text>
        <View style={styles.codePanel}>
          <Text selectable style={styles.code} testID="lobby-party-code">{party.code}</Text>
        </View>

        {self.status === "pending" ? (
          <View style={styles.nameRow}>
            <TextField
              accessibilityLabel="Name"
              autoCapitalize="words"
              autoCorrect={false}
              maxLength={24}
              onChangeText={setNameValue}
              onSubmitEditing={submitName}
              placeholder="Name"
              returnKeyType="done"
              style={styles.nameInput}
              testID="name-input"
              value={name}
            />
            <Button disabled={isSubmittingName || name.trim().length === 0} style={styles.joinButton} testID="submit-name-button" onPress={submitName}>Join lobby</Button>
          </View>
        ) : null}

        <View style={styles.participants}>
          {party.participants.map((participant) => <ParticipantRow key={participant.id} participant={participant} />)}
        </View>
        <InlineError message={lastError?.message ?? null} />
      </View>

      {isHost ? (
        <Button disabled={self.status !== "joined"} style={styles.startButton} testID="start-game-button" onPress={pressStart}>Start game</Button>
      ) : null}
      <StartConfirmationModal
        visible={showStartConfirmation}
        onCancel={() => setShowStartConfirmation(false)}
        onConfirm={confirmStart}
      />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  screen: {
    justifyContent: "space-between",
    paddingTop: 34
  },
  top: {
    width: "100%"
  },
  title: {
    color: color.text,
    fontSize: 52,
    lineHeight: 58,
    fontWeight: "800",
    letterSpacing: -2,
    marginBottom: 34
  },
  codePanel: {
    minHeight: 118,
    borderRadius: radius.panel,
    borderWidth: 1.25,
    borderColor: color.border,
    backgroundColor: "rgba(18, 24, 30, 0.85)",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 24
  },
  code: {
    color: color.text,
    fontSize: 46,
    lineHeight: 54,
    fontWeight: "800",
    letterSpacing: 2.5
  },
  nameRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 28
  },
  nameInput: {
    flex: 1,
    minWidth: 0
  },
  joinButton: {
    minHeight: 64,
    flexBasis: 146,
    paddingHorizontal: 12
  },
  participants: {
    gap: 12
  },
  startButton: {
    width: "100%",
    marginTop: 32
  }
});
