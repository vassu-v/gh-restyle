#!/usr/bin/env bash
# Black-box Android emulator test for Gitling. Usage: e2e-android.sh path/to/app.apk
set -u
APK="${1:-}"; PKG=app.gitling; SHOTS=emulator-shots; DUMP=/tmp/ui.xml
FAILED=0; N=0
mkdir -p "$SHOTS"
[ -f "$APK" ] || { echo "FAIL apk-missing ($APK)"; exit 1; }

pass() { echo "PASS $1"; }
fail() { echo "FAIL $1"; FAILED=$((FAILED+1)); }
check() { if [ "$1" = ok ]; then pass "$2"; else fail "$2"; fi; }
shot() { N=$((N+1)); adb exec-out screencap -p > "$SHOTS/$(printf %02d $N)-$1.png" 2>/dev/null; }

# Dismiss "isn't responding" / Wait dialogs.
dismiss_anr() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  if adb exec-out cat /sdcard/ui.xml 2>/dev/null | grep -qi "isn't responding"; then
    echo "note: ANR dialog seen, tapping Wait"
    tap_text "Wait" >/dev/null 2>&1 || adb shell input keyevent KEYCODE_ENTER
  fi
}

# Dump the UI hierarchy to $DUMP, retrying (dump fails while animating).
ui_dump() {
  local i
  for i in 1 2 3 4 5; do
    if adb shell uiautomator dump /sdcard/ui.xml 2>&1 | grep -qi "dumped"; then
      adb exec-out cat /sdcard/ui.xml > "$DUMP" 2>/dev/null
      [ -s "$DUMP" ] && return 0
    fi
    sleep 1
  done
  return 1
}

# True if text (case-insensitive) is in any text= or content-desc= attribute.
has_text() {
  ui_dump || return 1
  grep -oiE '(text|content-desc)="[^"]*"' "$DUMP" | grep -qiF -- "$1"
}

wait_for_text() { # text timeout_s
  local end=$((SECONDS+${2:-30}))
  while [ $SECONDS -lt $end ]; do
    has_text "$1" && return 0
    dismiss_anr
    sleep 2
  done
  return 1
}

tap_text() { # tap centre of the first node whose text/content-desc contains $1
  ui_dump || return 1
  local xy
  xy=$(python3 - "$1" "$DUMP" <<'PY'
import re, sys
want = sys.argv[1].lower()
for m in re.finditer(r'<node [^>]*>', open(sys.argv[2], encoding='utf-8', errors='ignore').read()):
    n = m.group(0)
    t = re.search(r'\btext="([^"]*)"', n); d = re.search(r'content-desc="([^"]*)"', n)
    if want in ((t.group(1) if t else '') + '|' + (d.group(1) if d else '')).lower():
        b = re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', n)
        if b:
            x1, y1, x2, y2 = map(int, b.groups())
            print((x1 + x2) // 2, (y1 + y2) // 2); break
PY
)
  [ -n "$xy" ] || return 1
  adb shell input tap $xy
}

alive() { [ -n "$(adb shell pidof $PKG | tr -d '\r')" ]; }
foreground_ok() { adb shell dumpsys window 2>/dev/null | grep -E "mCurrentFocus|mFocusedApp" | grep -q "$PKG"; }

# 1. Install
if ! out=$(adb install -r "$APK" 2>&1) || ! echo "$out" | grep -q Success; then
  echo "$out"; fail install; exit 1
fi
pass install

# Keep the screen on and animations short so dumps succeed.
adb shell settings put global window_animation_scale 0 >/dev/null 2>&1
adb shell settings put global transition_animation_scale 0 >/dev/null 2>&1
adb shell settings put global animator_duration_scale 0 >/dev/null 2>&1
adb shell input keyevent KEYCODE_WAKEUP; adb shell wm dismiss-keyguard >/dev/null 2>&1

# 2. Launch
adb logcat -c
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
ok=bad; end=$((SECONDS+90))
while [ $SECONDS -lt $end ]; do
  alive && foreground_ok && { ok=ok; break; }
  dismiss_anr; sleep 3
done
check $ok launch-foreground; shot launch

# 3. First screen: welcome / sign-in wording (docs/ARCHITECTURE.md First run)
ok=bad
wait_for_text "Look around first" 90 && ok=ok
[ $ok = ok ] || has_text "Sign in with GitHub" && ok=ok
check $ok first-screen-signin-or-look-around; shot first-screen
cp "$DUMP" "$SHOTS/first-screen.xml" 2>/dev/null

# 4. Process still running after 20s
sleep 20
dismiss_anr
alive && check ok process-alive-after-20s || check bad process-alive-after-20s
shot alive-20s

# 5. Logcat: no crash or red box
adb logcat -d > "$SHOTS/logcat.txt" 2>&1
if grep -E "FATAL EXCEPTION" -A3 "$SHOTS/logcat.txt" | grep -q "$PKG"; then bad=1; else bad=0; fi
if grep -qiE "Unable to load script|RedBox|Invariant Violation|ReactNativeJS.*Unhandled" "$SHOTS/logcat.txt"; then bad=1; fi
[ ${bad:-0} = 0 ] && check ok logcat-clean || check bad logcat-clean
shot logcat

# 6. Sample mode: "Look around first" then Home with sample data (ARCHITECTURE.md: sample account "you")
ok=bad
if tap_text "Look around first"; then
  # Home shows sample data; accept any of the documented Home/sample words.
  for w in "trail-notes" "Needs you" "Inbox" "Feed" "Studio"; do
    wait_for_text "$w" 30 && { ok=ok; echo "note: saw '$w' on Home"; break; }
  done
fi
check $ok sample-mode-home; shot sample-home
if [ $ok = ok ]; then
  # Second sample screen: documented tab bar entries (Feed / Inbox / Repos / Studio).
  ok2=bad
  for t in "Inbox" "Repos" "Feed" "Studio"; do
    tap_text "$t" && sleep 2 && has_text "$t" && { ok2=ok; break; }
  done
  check $ok2 sample-second-screen; shot sample-second
else
  echo "SKIP sample-second-screen (sample mode not reached)"
fi

# 7. Deep links (ARCHITECTURE.md routes): repo screen then studio
alive && base=ok
adb shell am start -a android.intent.action.VIEW -d "gitling://repo/you/trail-notes" $PKG >/dev/null 2>&1
sleep 5; dismiss_anr
alive && foreground_ok && check ok deeplink-repo-alive || check bad deeplink-repo-alive
has_text "trail-notes" && echo "note: repo name visible after deep link" || echo "note: repo name not visible"
shot deeplink-repo
adb shell am start -a android.intent.action.VIEW -d "gitling://studio" $PKG >/dev/null 2>&1
sleep 5; dismiss_anr
alive && foreground_ok && check ok deeplink-studio-alive || check bad deeplink-studio-alive
shot deeplink-studio

# 8. Back press and rotation
adb shell input keyevent KEYCODE_BACK; sleep 2; dismiss_anr
if ! alive; then # Back from the root activity may legitimately close the UI; relaunch is not a crash
  adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep 8
fi
adb logcat -d | grep -E "FATAL EXCEPTION" -A3 | grep -q "$PKG" && check bad back-no-crash || check ok back-no-crash
shot back
adb shell settings put system accelerometer_rotation 0
adb shell settings put system user_rotation 1; sleep 4; dismiss_anr
alive && check ok rotate-landscape-alive || check bad rotate-landscape-alive
shot rotate-landscape
adb shell settings put system user_rotation 0; sleep 3
alive && check ok rotate-portrait-alive || check bad rotate-portrait-alive
shot rotate-portrait

# 9. Final artefacts and final crash scan
adb logcat -d > "$SHOTS/logcat.txt" 2>&1
ui_dump && cp "$DUMP" "$SHOTS/last-ui-dump.xml"
if grep -E "FATAL EXCEPTION" -A3 "$SHOTS/logcat.txt" | grep -q "$PKG"; then
  fail final-logcat-no-fatal
else pass final-logcat-no-fatal; fi

echo "Failures: $FAILED"
[ $FAILED -eq 0 ]
