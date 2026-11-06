import { partyRoute, useParty } from "@backline/client-sdk";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { AppScreen } from "../src/ui/AppScreen";
import { Button } from "../src/ui/Button";
import { InlineError } from "../src/ui/InlineError";
import { TextField } from "../src/ui/TextField";
import { color } from "../src/ui/theme";

export default function StartScreen(): React.JSX.Element {
  const router = useRouter();
  const { party, selfParticipantId, createParty, joinParty, isRestoring, lastError } = useParty();
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!party) {
      return;
    }
    if (!isRestoring) router.replace(partyRoute(party, selfParticipantId));
  }, [party, selfParticipantId, isRestoring, router]);

  const startParty = async (): Promise<void> => {
    setSubmitting(true);
    const didCreate = await createParty();
    setSubmitting(false);
    if (didCreate) {
      router.replace("/lobby");
    }
  };

  const join = async (): Promise<void> => {
    setSubmitting(true);
    const didJoin = await joinParty(code);
    setSubmitting(false);
    if (didJoin) {
      router.replace("/lobby");
    }
  };

  return (
    <AppScreen contentStyle={styles.screen}>
      <View style={styles.main}>
        <Text accessibilityRole="header" style={styles.title} testID="start-screen">Backline</Text>
        {isRestoring ? <ActivityIndicator accessibilityLabel="Restoring party" color={color.accent} size="small" style={styles.spinner} testID="restoring-indicator" /> : null}
        <View style={styles.actions}>
          <Button disabled={submitting || isRestoring} testID="create-party-button" onPress={startParty}>Start Party</Button>
          <TextField
            accessibilityLabel="Party code"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={4}
            onChangeText={(value) => setCode(value.toUpperCase())}
            placeholder="Party code"
            testID="party-code-input"
            value={code}
          />
          <Button disabled={submitting || isRestoring || code.length !== 4} variant="secondary" testID="join-party-button" onPress={join}>Join Party</Button>
        </View>
        <InlineError message={lastError?.message ?? null} />
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  screen: {
    justifyContent: "center"
  },
  main: {
    width: "100%"
  },
  title: {
    color: color.text,
    fontSize: 64,
    lineHeight: 70,
    fontWeight: "800",
    letterSpacing: -3.2,
    textAlign: "center",
    marginBottom: 74
  },
  spinner: {
    marginTop: -52,
    marginBottom: 31
  },
  actions: {
    gap: 28
  }
});
