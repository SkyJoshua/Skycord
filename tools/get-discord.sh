#!/usr/bin/env bash
# Downloads the Discord APKs named in core/config.json into discord/ and checks that Discord signed them.
set -euo pipefail
cd "$(dirname "$0")/.."
CERT=3c39d23cf9367849a5c699395647fe0e5bfea5a1f1f40d8c717ddc70f8bfa113
VERSION=$(node -p 'require("./core/config.json").discord')
SIGNER=${BT:-${ANDROID_HOME:-$HOME/Android/Sdk}/build-tools/36.0.0}/apksigner
mkdir -p discord
pids=()
for part in base config.arm64_v8a config.en config.xxhdpi; do
  file=discord/$([ $part = base ] && echo base || echo split_$part).apk
  [ -f "$file" ] || curl -fsSL --retry 3 -o "$file" "https://tracker.vendetta.rocks/tracker/download/$VERSION/$part" & pids+=($!)
done
for p in "${pids[@]}"; do wait "$p"; done
for file in discord/*.apk; do
  "$SIGNER" verify --print-certs "$file" 2>/dev/null | grep -q "^Signer #1 certificate SHA-256 digest: $CERT$" ||
    { echo "$file was not signed by Discord" >&2; rm -f "$file"; exit 1; }
done
echo "Discord $VERSION: signature OK"
