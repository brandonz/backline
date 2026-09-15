import type { PropsWithChildren } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { color } from "./theme";

interface AppScreenProps extends PropsWithChildren {
  contentStyle?: StyleProp<ViewStyle>;
}

export function AppScreen({ children, contentStyle }: AppScreenProps): React.JSX.Element {
  return (
    <SafeAreaView style={styles.safeArea}>
      <BackgroundGeometry />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.keyboardView}>
        <ScrollView
          contentContainerStyle={[styles.scrollContent, contentStyle]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.content}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function BackgroundGeometry(): React.JSX.Element {
  return (
    <View style={styles.geometry}>
      <View style={[styles.shape, styles.topLeft]} />
      <View style={[styles.shape, styles.topRight]} />
      <View style={[styles.shape, styles.bottomRight]} />
      <View style={[styles.circle, styles.bottomLeft]} />
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: color.background
  },
  keyboardView: {
    flex: 1
  },
  scrollContent: {
    flexGrow: 1
  },
  content: {
    flex: 1,
    width: "100%",
    maxWidth: 540,
    alignSelf: "center",
    paddingHorizontal: 24,
    paddingBottom: 24
  },
  geometry: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    pointerEvents: "none",
    overflow: "hidden"
  },
  shape: {
    position: "absolute",
    width: 190,
    height: 190,
    backgroundColor: "#1A222A",
    opacity: 0.38
  },
  topLeft: {
    top: -112,
    left: -54,
    transform: [{ rotate: "-43deg" }]
  },
  topRight: {
    top: 26,
    right: -130,
    transform: [{ rotate: "24deg" }]
  },
  bottomRight: {
    bottom: 88,
    right: -72,
    transform: [{ rotate: "45deg" }]
  },
  circle: {
    position: "absolute",
    width: 154,
    height: 154,
    borderRadius: 77,
    backgroundColor: "#1A222A",
    opacity: 0.33
  },
  bottomLeft: {
    bottom: -62,
    left: -60
  }
});
