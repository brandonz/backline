import type { PropsWithChildren } from "react";
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from "react-native";
import { color, radius } from "./theme";

interface ButtonProps extends PropsWithChildren {
  onPress: () => void;
  disabled?: boolean;
  variant?: "primary" | "secondary";
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Button({ children, onPress, disabled = false, variant = "primary", style, testID }: ButtonProps): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        variant === "primary" ? styles.primary : styles.secondary,
        pressed && !disabled && (variant === "primary" ? styles.primaryPressed : styles.secondaryPressed),
        disabled && styles.disabled,
        style
      ]}
    >
      <Text style={[styles.text, variant === "primary" ? styles.primaryText : styles.secondaryText]}>{children}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 64,
    borderRadius: radius.button,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20
  },
  primary: {
    backgroundColor: color.accent
  },
  secondary: {
    backgroundColor: "#202A34"
  },
  primaryPressed: {
    backgroundColor: color.accentPressed
  },
  secondaryPressed: {
    backgroundColor: color.surfacePressed
  },
  disabled: {
    opacity: 0.42
  },
  text: {
    fontSize: 21,
    fontWeight: "700",
    letterSpacing: -0.25
  },
  primaryText: {
    color: color.text
  },
  secondaryText: {
    color: color.text
  }
});
