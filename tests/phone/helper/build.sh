#!/usr/bin/env bash
# Builds the emulator check's helper app with the Android SDK's own tools, signed with the key the app under test is.
#
# Usage: tests/phone/helper/build.sh <helper.apk>, with ANDROID_HOME and the ANDROID_KEYSTORE_* and ANDROID_KEY_ALIAS
# variables of the release build set.
set -euo pipefail

OUT=$1
HERE=$(cd "$(dirname "$0")" && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "${WORK}"' EXIT
TOOLS=$(ls -d "${ANDROID_HOME}"/build-tools/*/ | sort -V | tail -n1)
JAR=$(ls "${ANDROID_HOME}"/platforms/*/android.jar | sort -V | tail -n1)

mkdir -p "${WORK}/classes" "${WORK}/dex"
javac --release 17 -cp "${JAR}" -d "${WORK}/classes" "${HERE}"/*.java
"${TOOLS}/d8" --lib "${JAR}" --min-api 26 --output "${WORK}/dex" $(find "${WORK}/classes" -name '*.class')
"${TOOLS}/aapt2" link -I "${JAR}" --manifest "${HERE}/AndroidManifest.xml" -o "${WORK}/plain.apk"
(cd "${WORK}/dex" && "${TOOLS}/aapt" add "${WORK}/plain.apk" classes.dex > /dev/null)
"${TOOLS}/zipalign" -f 4 "${WORK}/plain.apk" "${WORK}/aligned.apk"
"${TOOLS}/apksigner" sign --ks "${ANDROID_KEYSTORE_FILE}" --ks-pass env:ANDROID_KEYSTORE_PASSWORD --key-pass env:ANDROID_KEYSTORE_PASSWORD \
  --ks-key-alias "${ANDROID_KEY_ALIAS}" --v4-signing-enabled false --out "${OUT}" "${WORK}/aligned.apk"
