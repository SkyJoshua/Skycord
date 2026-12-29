#!/usr/bin/env bash
# Builds core.js and runs it in "Skycord Dev" without rebuilding the app. "off" goes back to the built-in one.
set -e
cd "$(dirname "$0")/.."; P=xyz.skyjoshua.skycord.dev
if [ "${1:-}" = off ]; then adb shell run-as $P rm -f files/dev-core.js; else
  (cd core && node build.mjs dev)
  adb shell "run-as $P sh -c 'mkdir -p files; cat > files/dev-core.js'" < core/dist/core.js
fi
adb reverse tcp:9090 tcp:9090 >/dev/null
adb shell am force-stop $P; adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
