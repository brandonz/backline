import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Button } from "./Button";
import { color, radius } from "./theme";

interface StartConfirmationModalProps {
  visible: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function StartConfirmationModal({ visible, onConfirm, onCancel }: StartConfirmationModalProps): React.JSX.Element {
  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onCancel}>
      <View style={styles.overlay}>
        <Pressable accessibilityRole="button" accessibilityLabel="Cancel" style={StyleSheet.absoluteFill} onPress={onCancel} />
        <View accessibilityViewIsModal style={styles.dialog}>
          <Text style={styles.title}>Start without pending users?</Text>
          <Button style={styles.action} testID="confirm-start-button" onPress={onConfirm}>Start game</Button>
          <Button variant="secondary" testID="cancel-start-button" onPress={onCancel}>Cancel</Button>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "center",
    padding: 28,
    backgroundColor: color.overlay
  },
  dialog: {
    borderRadius: radius.modal,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.surface,
    padding: 30,
    gap: 16
  },
  title: {
    color: color.text,
    fontSize: 30,
    lineHeight: 37,
    fontWeight: "700",
    letterSpacing: -0.8,
    marginBottom: 10
  },
  action: {
    marginTop: 0
  }
});
