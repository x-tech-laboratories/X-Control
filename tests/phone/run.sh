#!/usr/bin/env bash
# Opens X-Control's Android app on the connected emulator as a phone would and writes <results>/summary.md, with a
# screenshot, the page's text, the WebView's console, logcat and the daemon's own files for each step.
#
# Usage: tests/phone/run.sh <app.apk> <portal.apk> <runtime.apk> <results>
#
# <portal.apk> is the last build that was a portal (phone: "portal"), signed with the same key as <app.apk>.
#
# a. A fresh install without the X-Tech Node runtime shows the Install screen.
# b. With the runtime the page shows the Devices page and the daemon answers /health with its token.
# c. The portal build first, opened, then this build over it, as a phone updated through Obtainium: the Install
#    screen without the runtime, then the Devices page and the daemon with it.
# Each step fails on a blank page (its expected text missing), an uncaught error in the WebView's console, a crash, or
# an app Java handler the daemon could not load.
set -uo pipefail

APK=$1
PORTAL_APK=$2
RUNTIME_APK=$3
RES=$4
APP=com.xtechlaboratories.xcontrol
RUNTIME=com.xtechlaboratories.noderuntime
HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "${RES}"
SUMMARY="${RES}/summary.md"
FAILED=0
# What the Install screen and the Devices page show.
INSTALL_TEXT="Install the X-Tech Node runtime"
PORTAL_TEXT="Connect to X-Control"
PAGE_TEXT="Commands"

sh_() { adb shell "$@" | tr -d '\r'; }

adb wait-for-device
# Root reads the app's own files, as a release build allows no run-as; Google APIs images allow it.
adb root > /dev/null 2>&1 && sleep 3 && adb wait-for-device
{
  echo "## API $(sh_ getprop ro.build.version.sdk) ($(sh_ getprop ro.build.version.release)), WebView $(sh_ dumpsys package com.google.android.webview | grep -m1 versionName | tr -d ' ')"
  echo
  echo "| check | expected | got |"
  echo "|---|---|---|"
} > "${SUMMARY}"

# record <check> <expected> <got> [must]
record() {
  local got
  got=$(printf '%s' "$3" | tr '|\n' '/ ' | cut -c1-400)
  printf '| %s | %s | %s |\n' "$1" "$2" "${got}" >> "${SUMMARY}"
  echo "== $1: expected $2, got ${got}"
  if [ "${4:-}" = must ] && ! printf '%s' "$3" | grep -qF -- "$2"; then FAILED=1; fi
}

# record_absent <check> <text> [must]: fails when the text is there.
record_absent() {
  printf '| %s | none | %s |\n' "$1" "$(printf '%s' "$2" | tr '|\n' '/ ' | cut -c1-400)" >> "${SUMMARY}"
  echo "== $1: ${2:-none}"
  if [ "${3:-}" = must ] && [ -n "$2" ]; then FAILED=1; fi
}

finish() {
  cat "${SUMMARY}"
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then cat "${SUMMARY}" >> "${GITHUB_STEP_SUMMARY}"; fi
  exit "${FAILED}"
}

open_app() {
  adb shell am force-stop "${APP}"
  adb logcat -c
  adb shell am start -W -n "${APP}/.MainActivity" > /dev/null
}

install_app() {
  adb install -r "$1" | tail -n1
  # The daemon's notification on Android 13 and later, granted ahead so its start does not wait for the dialog.
  adb shell pm grant "${APP}" android.permission.POST_NOTIFICATIONS 2> /dev/null || true
}

# A file in the app's data folder, as root or through run-as.
app_file() { sh_ cat "/data/data/${APP}/$1" 2> /dev/null || sh_ run-as "${APP}" cat "$1" 2> /dev/null || true; }

# The page's text through the WebView's DevTools socket, which a debug build opens; empty when it cannot be read.
devtools_text() {
  local pid socket
  pid=$(sh_ pidof "${APP}" | awk '{print $1}')
  [ -n "${pid}" ] || return 0
  socket=$(sh_ cat /proc/net/unix | grep -o "webview_devtools_remote_${pid}" | head -n1)
  [ -n "${socket}" ] || return 0
  adb forward tcp:19222 "localabstract:${socket}" > /dev/null
  timeout 20 node "${HERE}/page_text.mjs" 19222 2> /dev/null || true
}

# The screen's text as Android's accessibility tree has it, the WebView's content included.
screen_text() {
  adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1
  sh_ cat /sdcard/ui.xml 2> /dev/null | grep -oE '(text|content-desc)="[^"]+"' | sed -E 's/^[a-z-]+="(.*)"$/\1/' | tr '\n' ' '
}

# wait_for <text> <seconds>: what the page shows, once it shows the text or the time is up.
SEEN=""
wait_for() {
  for _ in $(seq "$(($2 / 3))"); do
    # The emulator now and then ends the app's process when a Google service it uses restarts; it is opened again.
    if [ -z "$(sh_ pidof "${APP}")" ]; then
      echo "== the app's process is gone; opening it again"
      adb shell am start -n "${APP}/.MainActivity" > /dev/null
    fi
    SEEN="$(devtools_text) $(screen_text)"
    if printf '%s' "${SEEN}" | grep -qF -- "$1"; then return 0; fi
    sleep 3
  done
  return 1
}

# capture <step>: the screenshot, the page's text, logcat, the WebView's console and the daemon's own files.
capture() {
  local step=$1
  adb exec-out screencap -p > "${RES}/${step}.png"
  printf '%s\n' "${SEEN}" > "${RES}/${step}-page.txt"
  adb logcat -d > "${RES}/${step}-logcat.log" 2>&1
  grep -E 'Capacitor/Console|chromium|Capacitor: |XAppDaemon|AndroidRuntime|FATAL' "${RES}/${step}-logcat.log" > "${RES}/${step}-console.log"
  for file in daemon.json node.log last_exit.json; do
    app_file "files/x-app-daemon-run/${file}" > "${RES}/${step}-daemon-${file}"
  done
  if [ -s "${RES}/${step}-console.log" ]; then echo "== ${step}: console and daemon lines"; cat "${RES}/${step}-console.log"; fi
  if [ -s "${RES}/${step}-daemon-node.log" ]; then echo "== ${step}: the daemon's output"; tail -n 60 "${RES}/${step}-daemon-node.log"; fi
}

# check_screen <step> <check> <text> <seconds>: the step shows the text, and its console logged no uncaught error.
check_screen() {
  local step=$1
  wait_for "$3" "$4"
  capture "${step}"
  record "${step}: $2" "$3" "${SEEN}" must
  local uncaught
  uncaught="$(printf '%s' "${SEEN}" | grep -oE 'Uncaught: [^"]*' | head -n 3; grep -E 'Capacitor/Console|chromium' "${RES}/${step}-console.log" | grep -F 'Uncaught' | head -n 3)"
  record_absent "${step}: uncaught errors in the WebView" "${uncaught}" must
  record_absent "${step}: the app crashed" "$(grep -A1 'FATAL EXCEPTION' "${RES}/${step}-logcat.log" | grep -F "Process: ${APP}" | head -n 2)" must
}

# check_daemon <step>: the daemon's run file names its port and token, and /health answers with the token only.
check_daemon() {
  local step=$1 handshake port token
  handshake=$(cat "${RES}/${step}-daemon-daemon.json" 2> /dev/null)
  port=$(printf '%s' "${handshake}" | grep -o '"port":[0-9]*' | cut -d: -f2)
  token=$(printf '%s' "${handshake}" | grep -o '"token":"[0-9a-f]*"' | cut -d'"' -f4)
  record "${step}: the daemon's run file" '"port":' "${handshake:-no daemon.json}" must
  if [ -z "${port}" ]; then return; fi
  adb forward tcp:18765 "tcp:${port}" > /dev/null
  health() { curl -s -m 10 -w ' %{http_code}' "$@" http://127.0.0.1:18765/health; }
  record "${step}: /health with the token" " 200" "$(health -H "Authorization: Bearer ${token}")" must
  record "${step}: /health without the token" " 401" "$(health)" must
  local daemon_pid uid
  daemon_pid=$(sh_ pidof "${APP}:daemon")
  record "${step}: daemon runs in its own process" "${APP}:daemon" "$(sh_ cat "/proc/${daemon_pid}/cmdline" 2> /dev/null | tr '\0' ' ')" must
  # The page's side finds the daemon by reading its /proc entry as the app's own user, which a release build may hide.
  uid=$(sh_ stat -c %u "/data/data/${APP}")
  record "${step}: the daemon's /proc entry as the app's user reads it" "recorded" "cmdline owner $(sh_ stat -c %U:%G "/proc/${daemon_pid}/cmdline" 2>&1); /proc mounted $(sh_ grep -m1 ' /proc ' /proc/mounts | cut -d' ' -f4); as uid ${uid} without other groups: $(sh_ su "${uid},${uid}" cat "/proc/${daemon_pid}/cmdline" 2>&1 | tr '\0' ' ' | tr -s ' ')"
  record_absent "${step}: the app's Java handlers the daemon could not load" "$(grep -F 'XAppBridge: could not register' "${RES}/${step}-logcat.log" | sed 's/^.*handlers of //' | tr '\n' ' ')" must
}

case ",$(sh_ getprop ro.product.cpu.abilist)," in
  *,arm64-v8a,*) ;;
  *)
    record "arm64 code runs here" "yes" "no arm64-v8a in the ABI list" must
    finish
    ;;
esac

# ── a. Fresh install without the runtime ─────────────────────────────────────

adb uninstall "${RUNTIME}" > /dev/null 2>&1 || true
adb uninstall "${APP}" > /dev/null 2>&1 || true
install_app "${APK}"
open_app
check_screen a-fresh "Install screen without the runtime" "${INSTALL_TEXT}" 90

# ── b. With the runtime ──────────────────────────────────────────────────────

adb install -r "${RUNTIME_APK}" | tail -n1
open_app
check_screen b-runtime "Devices page with the runtime" "${PAGE_TEXT}" 180
check_daemon b-runtime

# ── c. Over the portal build, as Obtainium updates it ────────────────────────

adb uninstall "${RUNTIME}" > /dev/null 2>&1 || true
adb uninstall "${APP}" > /dev/null 2>&1 || true
install_app "${PORTAL_APK}"
open_app
check_screen c-portal "the portal build's first screen" "${PORTAL_TEXT}" 60
install_app "${APK}"
open_app
check_screen c-upgraded "Install screen after the update, without the runtime" "${INSTALL_TEXT}" 90
adb install -r "${RUNTIME_APK}" | tail -n1
open_app
check_screen c-upgraded-runtime "Devices page after the update, with the runtime" "${PAGE_TEXT}" 180
check_daemon c-upgraded-runtime

finish
