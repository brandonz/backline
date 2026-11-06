#!/usr/bin/env bash
# Installs the release APK on the running emulator and waits until the package
# manager reports it. Right after boot an install can report Success and still
# be gone moments later, so verify and retry.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
apk="${1:-$root/apps/client/android/app/build/outputs/apk/release/app-release.apk}"
app_id="${APP_ID:-com.backline.app.dev}"

adb wait-for-device
until adb shell pm list packages >/dev/null 2>&1; do sleep 2; done

for attempt in 1 2 3; do
  adb install -r "$apk" || true
  for _ in 1 2 3 4 5; do
    if adb shell pm path "$app_id" 2>/dev/null | grep -q '^package:'; then
      echo "$app_id installed"
      exit 0
    fi
    sleep 3
  done
  echo "$app_id not found after install (attempt $attempt), retrying" >&2
done
echo "Could not install $app_id" >&2
exit 1
