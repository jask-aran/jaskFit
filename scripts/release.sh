#!/usr/bin/env bash
# Ship the current src/ to the installed jaskFit app: build, zip, upload to R2 under jaskfit/, then point
# jaskfit/version.json at it. The app checks on launch and on resume and offers a restart into the new bundle.
# Usage: scripts/release.sh [--apk] "what changed"   (notes optional; shown in the app's "Update ready" toast)
# --apk also builds the APK from this same bundle and installs it on the phone over adb (needed when native code or
# the updater itself changes), so the APK's built-in version and the manifest always agree.
# Uses the logged-in wrangler. The bucket's root version.json belongs to the old Calorie tracker app: never write it.
set -euo pipefail
cd "$(dirname "$0")/.."
APK=; [ "${1:-}" = "--apk" ] && { APK=1; shift; }
B=calorie-tracker-updates/jaskfit
V="$(date -u +%Y.%m.%d-%H%M%S)"
BUNDLE_VERSION="$V" node --max-old-space-size=4096 node_modules/.bin/vite build
T="$(mktemp -d)"; (cd dist && zip -qr "$T/$V.zip" .)
wrangler r2 object put "$B/bundles/$V.zip" --file "$T/$V.zip" --content-type application/zip --remote >/dev/null
SUM="$(sha256sum "$T/$V.zip" | cut -d' ' -f1)"
NOTES="${1:-}" python3 -c 'import json,os,sys; v,c=sys.argv[1:3]; n=os.environ["NOTES"]; print(json.dumps({"version":v,"url":f"bundles/{v}.zip","checksum":c,**({"notes":n} if n else {})}))' "$V" "$SUM" > "$T/version.json"
# The manifest goes last, so a phone never sees a version whose zip isn't there yet.
wrangler r2 object put "$B/version.json" --file "$T/version.json" --content-type application/json --cache-control no-store --remote >/dev/null
echo "Released $V"
if [ -n "$APK" ]; then
  npx cap sync android >/dev/null
  (cd android && JAVA_HOME="$HOME/.local/share/conduit-android-jdk" ANDROID_HOME="$HOME/Android/Sdk" ./gradlew -q assembleDebug --no-daemon -Dorg.gradle.jvmargs=-Xmx2g)
  ADB=/mnt/c/Users/jaska/AppData/Local/Android/Sdk/platform-tools/adb.exe
  DEV="$($ADB devices | awk '/R5CY13T1GKJ/{print $1; exit}')"
  [ -n "$DEV" ] && $ADB -s "$DEV" install -r "$(wslpath -w android/app/build/outputs/apk/debug/app-debug.apk)" || echo "Phone not connected: APK at android/app/build/outputs/apk/debug/app-debug.apk"
fi
