import type { TextInputProps } from "react-native";
import { StyleSheet, TextInput } from "react-native";
import { color, radius } from "./theme";

export function TextField(props: TextInputProps): React.JSX.Element {
  const { style, ...inputProps } = props;
  return (
    <TextInput
      placeholderTextColor={color.muted}
      selectionColor={color.accent}
      style={[styles.input, style]}
      {...inputProps}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: 64,
    paddingHorizontal: 20,
    borderColor: color.border,
    borderWidth: 1.25,
    borderRadius: radius.input,
    color: color.text,
    backgroundColor: "rgba(18, 24, 30, 0.82)",
    fontSize: 20,
    fontWeight: "500"
  }
});
