#!/usr/bin/env bash
# Builds the copy for Google Play: an app bundle signed with the upload key, to upload in Play Console by hand. It has no
# updater of its own for the app itself (src/release), and sells the Trends subscription. Nothing is published by this.
# The key is ~/.config/jaskfit/upload.keystore, its password android/keystore.properties; neither is in the repo.
set -euo pipefail
cd "$(dirname "$0")/.."
V="$(date -u +%Y.%m.%d-%H%M%S)"; D="${V:0:10}"; CODE=$(( $(date -u -d "${D//./-} ${V:11:2}:${V:13:2}:${V:15:2}" +%s) / 60 ))
[ -f android/keystore.properties ] || { echo "No upload key: android/keystore.properties is missing" >&2; exit 1; }
node scripts/fonts.mjs
BUNDLE_VERSION="$V" node --max-old-space-size=4096 node_modules/.bin/vite build
npx cap sync android >/dev/null
(cd android && APK_VERSION_CODE="$CODE" APK_VERSION_NAME="$V" JAVA_HOME="$HOME/.local/share/conduit-android-jdk" ANDROID_HOME="$HOME/Android/Sdk" ./gradlew -q bundleRelease --no-daemon -Dorg.gradle.jvmargs=-Xmx2g)
mkdir -p release; cp android/app/build/outputs/bundle/release/app-release.aab "release/jaskfit-$V.aab"
echo "release/jaskfit-$V.aab (code $CODE)"
