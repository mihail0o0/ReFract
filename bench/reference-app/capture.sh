#!/usr/bin/env bash
# Builds the reference app, boots an iOS 26 simulator, renders every bench scene
# with Apple's liquid glass and saves screenshots to bench/references/<scene>.png.
# Runs on GitHub Actions (macOS runner) or on any Mac with Xcode 26.
# Usage: bench/reference-app/capture.sh [scene-id ...]
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
BENCH="$(cd "$HERE/.." && pwd)"
OUT="$BENCH/references"
BUNDLE="com.remenex.refract.reference"
SETTLE="${SETTLE:-4}"
mkdir -p "$OUT"

echo "== Xcode"; xcodebuild -version

echo "== Build"
xcodebuild -project "$HERE/RefractReference.xcodeproj" -target RefractReference \
  -sdk iphonesimulator -configuration Debug -arch arm64 \
  SYMROOT="$HERE/build" CODE_SIGNING_ALLOWED=NO -quiet build
APP="$HERE/build/Debug-iphonesimulator/RefractReference.app"

echo "== Simulator"
RUNTIME="$(xcrun simctl list runtimes -j | python3 -c '
import json, sys
rs = [r for r in json.load(sys.stdin)["runtimes"]
      if r.get("platform") == "iOS" and r.get("isAvailable") and int(r["version"].split(".")[0]) >= 26]
rs.sort(key=lambda r: [int(x) for x in r["version"].split(".")])
print(rs[-1]["identifier"] if rs else "")')"
[ -n "$RUNTIME" ] || { echo "No iOS 26+ simulator runtime installed"; xcrun simctl list runtimes; exit 1; }
echo "runtime: $RUNTIME"

UDID=""
for TYPE in "iPhone 17 Pro" "iPhone 16 Pro"; do
  if UDID="$(xcrun simctl create refract-capture "$TYPE" "$RUNTIME" 2>/dev/null)"; then
    echo "device: $TYPE ($UDID)"; break
  fi
done
[ -n "$UDID" ] || { echo "Could not create an iPhone 17 Pro / 16 Pro simulator"; exit 1; }
cleanup() { xcrun simctl shutdown "$UDID" >/dev/null 2>&1 || true; xcrun simctl delete "$UDID" >/dev/null 2>&1 || true; }
trap cleanup EXIT

xcrun simctl boot "$UDID"
xcrun simctl bootstatus "$UDID" -b
xcrun simctl install "$UDID" "$APP"
DATA="$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data)"
mkdir -p "$DATA/Documents/bench"
cp "$BENCH/scenes/scenes.json" "$DATA/Documents/bench/"
cp -R "$BENCH/backgrounds" "$DATA/Documents/bench/"

SCENES="$(python3 -c '
import json, sys
only = sys.argv[2:]
for s in json.load(open(sys.argv[1]))["scenes"]:
    if not only or s["id"] in only: print(s["id"], s["appearance"])' "$BENCH/scenes/scenes.json" "$@")"

# Warm-up launch: first launch after install is slower.
xcrun simctl launch "$UDID" "$BUNDLE" --scene "$(echo "$SCENES" | head -1 | cut -d' ' -f1)" >/dev/null
sleep 6
xcrun simctl terminate "$UDID" "$BUNDLE" || true

while read -r ID APPEARANCE; do
  [ -n "$ID" ] || continue
  xcrun simctl ui "$UDID" appearance "$APPEARANCE"
  xcrun simctl launch --terminate-running-process "$UDID" "$BUNDLE" --scene "$ID" >/dev/null
  sleep "$SETTLE"
  xcrun simctl io "$UDID" screenshot --type=png "$OUT/$ID.png" >/dev/null 2>&1
  echo "captured $ID ($(sips -g pixelWidth -g pixelHeight "$OUT/$ID.png" | awk '/pixel/ {printf "%s ", $2}'))"
  xcrun simctl terminate "$UDID" "$BUNDLE" || true
done <<< "$SCENES"

echo "== Done: $(ls "$OUT"/*.png | wc -l | tr -d ' ') reference(s) in bench/references"
