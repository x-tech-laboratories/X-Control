#!/usr/bin/env bash
# Opens X-Control's Android app on the connected emulator as a phone would and writes <results>/summary.md, with a
# screenshot, the page's text, the WebView's console, logcat and the daemon's own files for each step.
#
# Usage: tests/phone/run.sh <app.apk> <portal.apk> <runtime.apk> <helper.apk> <results>
#
# <helper.apk> is the small app of tests/phone/helper, which posts a chat notification and plays a pretend song.
# <portal.apk> is the last build that was a portal (phone: "portal"), signed with the same key as <app.apk>.
#
# a. A fresh install without the X-Tech Node runtime shows the Install screen.
# b. With the runtime the page shows the Devices page and the daemon answers /health with its token.
# c. The portal build first, opened, then this build over it, as a phone updated through Obtainium: the Install
#    screen without the runtime, then the Devices page and the daemon with it.
# d. After b, notifications and media: the phone's page asks for notification access and opens Android's setting for it;
#    once allowed, another app's notification and player are rows, and dismissing, pressing a button, replying and the
#    media commands reach that app; taking the access away empties them.
# e. After d, the phone's own parts: its page asks for calls, messages, contacts and the lock; once granted, a call and a
#    text message made at the emulator's console and a contact are rows, and Android's share sheet opens the Send page.
# f. After c, as an app that may lock the phone cannot be uninstalled: Android's question about it, then locking.
# Each step fails on a blank page (its expected text missing), an uncaught error in the WebView's console, a crash, or
# an app Java handler the daemon could not load.
set -uo pipefail

APK=$1
PORTAL_APK=$2
RUNTIME_APK=$3
HELPER_APK=$4
RES=$5
APP=com.xtechlaboratories.xcontrol
RUNTIME=com.xtechlaboratories.noderuntime
HELPER=org.example.phonehelper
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

# ── The daemon's calls ───────────────────────────────────────────────────────

# use_daemon <step>: call_daemon asks the daemon the step found, at its forwarded port with its token.
TOKEN=""
use_daemon() {
  local port
  port=$(grep -o '"port":[0-9]*' "${RES}/$1-daemon-daemon.json" | cut -d: -f2)
  TOKEN=$(grep -o '"token":"[0-9a-f]*"' "${RES}/$1-daemon-daemon.json" | cut -d'"' -f4)
  adb forward tcp:18765 "tcp:${port}" > /dev/null
}

# call_daemon <path> <arguments as a JSON list>, as the app's page calls it.
call_daemon() { curl -s -m 20 -H "Authorization: Bearer ${TOKEN}" -H 'content-type: application/json' -d "$2" "http://127.0.0.1:18765/api/$1"; }
own_command() { call_daemon this_device/run_own_command "[\"$1\", $2]"; }

# wait_row <plugin> <text> <seconds>: the first row holding the text, in ROW, once there is one or the time is up.
ROW=""
wait_row() {
  for _ in $(seq "$3"); do
    ROW=$(call_daemon call/list_device_status '[]' | node "${HERE}/rows.mjs" "$1" "$2")
    [ -n "${ROW}" ] && return 0
    sleep 1
  done
  return 1
}

# wait_no_row <plugin> <text> <seconds>: the same row once it is gone, so an empty ROW.
wait_no_row() {
  for _ in $(seq "$3"); do
    wait_row "$1" "$2" 1 || return 0
    sleep 1
  done
  return 1
}

# wait_log <text> <seconds>: the helper app's log lines, once one holds the text or the time is up.
LOGGED=""
wait_log() {
  for _ in $(seq "$2"); do
    LOGGED=$(adb logcat -d -s PhoneHelper:I | tr -d '\r' | sed 's/^.*PhoneHelper: //' | tail -n 8)
    printf '%s' "${LOGGED}" | grep -qF -- "$1" && return 0
    sleep 1
  done
  return 1
}

notice_id() { printf '%s' "${ROW}" | cut -d' ' -f1 | cut -d: -f2; }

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

# ── d. Notifications and media ───────────────────────────────────────────────

use_daemon b-runtime
own_page() { adb shell am start -a android.intent.action.VIEW -d x-control://devices/this "${APP}" > /dev/null; }

own_page
check_screen d-no-access "the phone's page asks for notification access" "Notifications and media" 60
wait_row notification access 10
record "d: the row without access" "access false" "${ROW}" must
# With the app in front, as when its button is pressed.
record "d: opening Android's setting" "" "$(call_daemon this_device/open_access_setting '["notification_access"]')"
sleep 3
adb exec-out screencap -p > "${RES}/d-setting.png"
record "d: Android's setting is in front" "com.android.settings" "$(sh_ dumpsys activity activities | grep -m1 -E 'topResumedActivity|mResumedActivity')" must

adb shell cmd notification allow_listener "${APP}/${APP}.NoticeListener"
wait_row notification "access true" 30
record "d: the row once access is allowed" "access true" "${ROW}" must

adb logcat -c
adb install -r "${HELPER_APK}" | tail -n1
adb shell pm grant "${HELPER}" android.permission.POST_NOTIFICATIONS
adb shell am start -W -n "${HELPER}/.HelperActivity" > /dev/null
wait_row notification "Lunch today" 30
record "d: another app's notification is a row" '"app":"Phone Helper","title":"Lunch today","body":"At noon by the river"' "${ROW}" must
record "d: with its button and reply" '"actions":["Mark as read"],"can_reply":true' "${ROW}" must
CHAT=$(notice_id)
record "d: pressing its button" '"pressed":"Mark as read"' "$(own_command notification_act "{\"id\": ${CHAT:-0}, \"action\": \"Mark as read\"}")" must
wait_log "pressed read" 10
record "d: the app hears the press" "pressed read" "${LOGGED}" must
record "d: replying" '"replied":true' "$(own_command notification_reply "{\"id\": ${CHAT:-0}, \"text\": \"See you there\"}")" must
wait_log "replied See you there" 10
record "d: the app hears the reply" "replied See you there" "${LOGGED}" must

wait_row mpris "Helper Song" 15
record "d: the app's player is a row" 'player:Phone Helper {"title":"Helper Song","artist":"Helper Artist"' "${ROW}" must
record "d: pausing it" '"done":"Pause"' "$(own_command media_pause '{"player": "Phone Helper"}')" must
wait_log "paused Helper Song" 10
record "d: the app hears the pause" "paused Helper Song" "${LOGGED}" must
wait_row mpris '"is_playing":false' 10
record "d: the row says it is paused" '"is_playing":false' "${ROW}" must
own_command media_set_position '{"player": "Phone Helper", "position": 90000}' > /dev/null
wait_log "at 90000" 10
record "d: the app hears the seek" "playing Helper Song at 90000" "${LOGGED}" must
own_command media_next '{"player": "Phone Helper"}' > /dev/null
wait_row mpris "Next Helper Song" 10
record "d: the row follows to the next song" '"title":"Next Helper Song"' "${ROW}" must

# Posted by the shell, as root has no notifications of its own.
adb shell "su shell cmd notification post -t 'Water the plants' garden 'The tomatoes first'" > /dev/null
wait_row notification "Water the plants" 15
record "d: a second notification is a row" '"title":"Water the plants","body":"The tomatoes first"' "${ROW}" must
record "d: Android lists it before it is dismissed" "garden" "$(sh_ cmd notification list | grep -F garden)" must
own_page
check_screen d-notices "the phone's page lists them" "Water the plants" 60
record "d: dismissing one" '"dismissed":1' "$(own_command notification_dismiss "{\"id\": $(notice_id)}")" must
sleep 2
record_absent "d: Android still shows it" "$(sh_ cmd notification list | grep -F garden)" must
wait_no_row notification "Water the plants" 10
record_absent "d: its row is still there" "${ROW}" must
wait_row notification '"app":"X-Control"' 1
record_absent "d: X-Control's own notifications listed" "${ROW}" must

adb shell cmd notification disallow_listener "${APP}/${APP}.NoticeListener"
wait_row notification "access false" 15
record "d: the row once access is taken away" "access false" "${ROW}" must
wait_no_row notification "Lunch today" 10
record_absent "d: notifications left without access" "${ROW}" must
wait_no_row mpris "player:" 10
record_absent "d: players left without access" "${ROW}" must
capture d-end
adb uninstall "${HELPER}" > /dev/null 2>&1 || true

# ── e. Calls, messages, contacts and the share sheet ─────────────────────────

adb logcat -c
own_page
check_screen e-no-access "the phone's page asks for calls, messages and contacts" "Contacts" 60
for part in telephony sms contacts; do
  wait_row "${part}" "access false" 10
  record "e: the ${part} row before it is granted" "access false" "${ROW}" must
done
wait_row connectivity_report "sim:0" 5
record "e: the SIM's carrier and signal" '"carrier":' "${ROW}" must

# A contact of the number that calls and writes below.
adb shell content insert --uri content://com.android.contacts/raw_contacts --bind account_name:n: --bind account_type:n:
CONTACT=$(sh_ content query --uri content://com.android.contacts/raw_contacts --projection _id | grep -oE '_id=[0-9]+' | tail -n1 | cut -d= -f2)
adb shell content insert --uri content://com.android.contacts/data --bind "raw_contact_id:i:${CONTACT}" --bind mimetype:s:vnd.android.cursor.item/name --bind data1:s:Ada
adb shell content insert --uri content://com.android.contacts/data --bind "raw_contact_id:i:${CONTACT}" --bind mimetype:s:vnd.android.cursor.item/phone_v2 --bind data1:s:5550100

for permission in READ_PHONE_STATE READ_CALL_LOG READ_SMS SEND_SMS READ_CONTACTS; do
  record_absent "e: granting ${permission}" "$(sh_ pm grant "${APP}" "android.permission.${permission}" 2>&1 | head -n 2)" must
done
# Back to the front, as after Android's own question, so X-App tells the daemon.
adb shell input keyevent HOME
sleep 1
own_page
for part in telephony sms contacts; do
  wait_row "${part}" "access true" 70
  record "e: the ${part} row once granted" "access true" "${ROW}" must
done
wait_row contacts '"name":"Ada"' 10
record "e: the contact is a row" '"numbers":["5550100"]' "${ROW}" must

adb emu sms send 5550100 Lunch at noon > /dev/null
wait_row sms "Lunch at noon" 20
record "e: a text message is a row" '"body":"Lunch at noon"' "${ROW}" must
wait_row sms "conversation:" 5
record "e: its conversation, unread" '"numbers":["5550100"],"unread":1' "${ROW}" must
record "e: sending one, as far as the emulator can" '"sent":true' "$(own_command send_message '{"number": "5550100", "text": "On my way"}')"

record "e: silencing with no call" "not ringing" "$(own_command silence_ringer '{}')" must
adb emu gsm call 5550100 > /dev/null
wait_row telephony '"state":"ringing","number":"5550100"' 20
record "e: a ringing call is a row, with the contact's name" '"name":"Ada"' "${ROW}" must
record "e: silencing it" '"silenced":true' "$(own_command silence_ringer '{}')" must
record "e: the ringtone is muted" "Muted: true" "$(sh_ dumpsys audio | grep -A2 -m1 -E '^- STREAM_RING:' | tr '\n' ' ')"
adb emu gsm cancel 5550100 > /dev/null
wait_no_row telephony "call {" 15
record_absent "e: the call's row once it is over" "${ROW}" must
wait_row telephony "missed:" 20
record "e: the missed call is a row" '"number":"5550100","name":"Ada"' "${ROW}" must
own_page
check_screen e-rows "the phone's page shows the conversation, the reply last" "You: On my way" 60

adb shell am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT https://example.org/bread -n "${APP}/.ShareActivity" > /dev/null
check_screen e-share "a shared link opens the Send page" "https://example.org/bread" 30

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

# ── f. Locking ───────────────────────────────────────────────────────────────

use_daemon c-upgraded-runtime
own_page
wait_row lock "access false" 60
record "f: the row before locking is allowed" "access false" "${ROW}" must
record "f: opening Android's question" "" "$(call_daemon this_device/open_access_setting '["lock"]')"
sleep 3
adb exec-out screencap -p > "${RES}/f-question.png"
record "f: Android's question is in front" "DeviceAdminAdd" "$(sh_ dumpsys activity activities | grep -m1 -E 'topResumedActivity|mResumedActivity')" must
adb shell input keyevent BACK
sh_ dpm set-active-admin "${APP}/.LockAdmin" > /dev/null
wait_row lock "access true" 15
record "f: the row once allowed" "access true" "${ROW}" must
record "f: locking" '"locked":true' "$(own_command lock_session '{}')" must
sleep 2
record "f: the screen is off" "off" "$(sh_ dumpsys power | grep -m1 mWakefulness= | sed -E 's/.*(Asleep|Dozing).*/off/')" must

finish
