import type { Participant } from "@backline/protocol";
import { StyleSheet, Text, View } from "react-native";
import { color, radius } from "./theme";

interface ParticipantRowProps {
  participant: Participant;
}

export function ParticipantRow({ participant }: ParticipantRowProps): React.JSX.Element {
  const pending = participant.status === "pending";
  const dotColor = pending
    ? color.pending
    : participant.connected
      ? color.connected
      : color.disconnected;
  return (
    <View style={styles.row}>
      <View style={[styles.dot, { backgroundColor: dotColor }]} />
      <Text numberOfLines={1} style={[styles.name, pending && styles.pendingName]} testID={pending ? "participant-pending" : "participant-joined"}>
        {pending ? "Choosing name…" : participant.name}
      </Text>
      {pending ? <Text accessibilityLabel="Choosing name" style={styles.pendingIndicator}>•••</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 76,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radius.panel,
    borderWidth: 1,
    borderColor: "#2B353F",
    backgroundColor: "rgba(16, 22, 27, 0.88)",
    paddingHorizontal: 22,
    gap: 20
  },
  dot: {
    width: 19,
    height: 19,
    borderRadius: 10
  },
  name: {
    flex: 1,
    color: color.text,
    fontSize: 20,
    fontWeight: "600"
  },
  pendingName: {
    color: color.muted,
    fontWeight: "500"
  },
  pendingIndicator: {
    color: color.muted,
    fontSize: 22,
    letterSpacing: 2,
    marginTop: -5
  }
});
