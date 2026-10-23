import type { ConfigContext, ExpoConfig } from "expo/config";

// Branding for this game. Forks change these three values.
const APP_NAME = "Backline";
const APP_SLUG = "backline";
const BUNDLE_ID = "com.backline.app";

type AppEnvironment = "development" | "preview" | "production";

const variants: Record<AppEnvironment, { nameSuffix: string; idSuffix: string }> = {
  development: { nameSuffix: " (Dev)", idSuffix: ".dev" },
  preview: { nameSuffix: " (Preview)", idSuffix: ".preview" },
  production: { nameSuffix: "", idSuffix: "" }
};

function readAppEnvironment(): AppEnvironment {
  const value = process.env.APP_ENV ?? "development";
  if (value in variants) return value as AppEnvironment;
  throw new Error(`APP_ENV must be development, preview, or production (got "${value}")`);
}

const appEnv = readAppEnvironment();
const serverUrl = process.env.EXPO_PUBLIC_SERVER_URL;

// Store and test builds must point at a real HTTPS server; the localhost
// fallback in app/_layout.tsx only exists for development.
if (appEnv !== "development" && !serverUrl?.startsWith("https://")) {
  throw new Error(`EXPO_PUBLIC_SERVER_URL must be an https:// URL when APP_ENV=${appEnv}`);
}

const { nameSuffix, idSuffix } = variants[appEnv];
const bundleIdentifier = `${BUNDLE_ID}${idSuffix}`;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: `${APP_NAME}${nameSuffix}`,
  slug: APP_SLUG,
  version: "0.1.0",
  // A distinct scheme per variant lets dev and prod builds sit side by side.
  scheme: `${APP_SLUG}${idSuffix.replace(".", "-")}`,
  orientation: "portrait",
  userInterfaceStyle: "dark",
  web: {
    bundler: "metro",
    output: "single"
  },
  experiments: {
    typedRoutes: true
  },
  ios: {
    bundleIdentifier
  },
  android: {
    package: bundleIdentifier
  },
  plugins: ["expo-secure-store"],
  extra: {
    appEnv
  }
});
