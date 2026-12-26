#!/bin/bash
set -euo pipefail
bundle=com.plyt.mobile.cloud
app=build/Build/Products/Debug-iphonesimulator/PLYT.app
out="$RUNNER_TEMP"
pick_device() {
  xcrun simctl list devices available -j | python3 -c 'import sys,json
family=sys.argv[1]
devices=json.load(sys.stdin)["devices"]
print(next(d["udid"] for runtime in reversed(sorted(devices)) if "iOS" in runtime for d in devices[runtime] if d["name"].startswith(family)))' "$1"
}
boot_device() {
  xcrun simctl boot "$1" || xcrun simctl list devices | grep -F "($1) (Booted)"
  xcrun simctl bootstatus "$1" -b
}
check_flag() {
  for n in {1..35}; do
    if [[ -f "$data/Documents/$1" ]]; then return 0; fi
    sleep 1
  done
  echo "Missing checkpoint $1 for $family"
  xcrun simctl io "$id" screenshot "$out/$family-failure.png"
  return 1
}
phone=$(pick_device iPhone)
tablet=$(pick_device iPad)
mkdir -p "$out/original"
ditto "$app" "$out/original/PLYT.app"
(
  cd Tests/Redirector
  xcodegen generate
  xcodebuild -project Redirector.xcodeproj -scheme Redirector -configuration Debug \
    -destination 'generic/platform=iOS Simulator' -derivedDataPath build CODE_SIGN_IDENTITY=- build \
    | tee /tmp/redirector.log | grep -E 'error:|BUILD ' || { tail -40 /tmp/redirector.log; exit 1; }
)

# Rebuild only in the runner's working copy. The downloadable builds above
# contain neither this fixture nor the simulator-only compiler condition.
cp Tests/SimulatorProbe.swift Shared/SimulatorProbe.swift
xcodegen generate
xcodebuild -project PLYT.xcodeproj -scheme PLYT -configuration Debug -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath build SWIFT_ACTIVE_COMPILATION_CONDITIONS='DEBUG PLYT_OAUTH_PROBE' \
  CODE_SIGN_IDENTITY=- build | tee /tmp/probe.log | grep -E 'error:|BUILD ' || { tail -40 /tmp/probe.log; exit 1; }
for family in iPhone iPad; do
  id="$phone"; if [[ "$family" == iPad ]]; then id="$tablet"; fi
  boot_device "$id"
  xcrun simctl install "$id" "$out/original/PLYT.app"
  xcrun simctl launch "$id" "$bundle"
  sleep 6
  xcrun simctl io "$id" screenshot "$out/$family-login.png"
  xcrun simctl spawn "$id" launchctl list | grep -F "$bundle"
  xcrun simctl terminate "$id" "$bundle"
  xcrun simctl install "$id" Tests/Redirector/build/Build/Products/Debug-iphonesimulator/Redirector.app
  xcrun simctl install "$id" "$app"
  data=$(xcrun simctl get_app_container "$id" "$bundle" data)
  xcrun simctl launch "$id" "$bundle" --prepare-oauth
  check_flag ready
  echo "$family PASS pending login in Keychain and invalid callback rejection" | tee -a "$out/OAuth-check.txt"
  if [[ "$family" == iPad ]]; then xcrun simctl terminate "$id" "$bundle"; fi
  xcrun simctl launch "$id" com.plyt.testing.redirector
  check_flag exchanged
  echo "$family PASS OS callback, simulated exchange and profile load" | tee -a "$out/OAuth-check.txt"
  sleep 2
  xcrun simctl io "$id" screenshot "$out/$family-simulated-home.png"
  xcrun simctl terminate "$id" "$bundle"
  xcrun simctl launch "$id" "$bundle"
  check_flag resumed
  echo "$family PASS cold launch with simulated refresh and Keychain rotation" | tee -a "$out/OAuth-check.txt"
  for page in chats room friends profile monitor; do
    xcrun simctl terminate "$id" "$bundle"
    SIMCTL_CHILD_PLYT_PAGE="$page" xcrun simctl launch "$id" "$bundle"
    if [[ "$page" == monitor ]]; then check_flag monitor; sleep 1; else sleep 3; fi
    xcrun simctl spawn "$id" launchctl list | grep -F "$bundle"
    xcrun simctl io "$id" screenshot "$out/$family-$page.png"
  done
  xcrun simctl shutdown "$id"
done
