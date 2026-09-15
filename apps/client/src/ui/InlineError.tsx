import { StyleSheet, Text } from "react-native";
import { color } from "./theme";

export function InlineError({ message }: { message: string | null }): React.JSX.Element | null {
  if (!message) {
    return null;
  }
  return <Text accessibilityLiveRegion="polite" style={styles.text}>{message}</Text>;
}

const styles = StyleSheet.create({
  text: {
    color: color.danger,
    fontSize: 15,
    lineHeight: 21,
    textAlign: "center",
    marginTop: 14
  }
});
