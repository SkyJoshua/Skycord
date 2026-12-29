#!/usr/bin/env bash
# Builds Skycord into out/. Usage: ./build.sh [--install]
# SKYCORD_DEV=1 builds "Skycord Dev" into out-dev/: a separate app that tools/eval.mjs can run code in. Don't log in on it.
set -euo pipefail
cd "$(dirname "$0")"
PKG=xyz.skyjoshua.skycord LABEL=Skycord OUT=out DEV=${SKYCORD_DEV:+1}
[ -n "$DEV" ] && PKG+=.dev LABEL+=" Dev" OUT+=-dev
SDK=${ANDROID_HOME:-$HOME/Android/Sdk}; export BT=$SDK/build-tools/36.0.0
[ -n "${CI:-}" ] || export JAVA_HOME=/usr/lib/jvm/java-25-openjdk
./tools/get-discord.sh
W=.work$DEV; rm -rf "$W" "$OUT"; mkdir -p "$W/cls" "$W/loader" "$W/dex" "$W/apk" "$OUT"

if [ ! -f skycord.keystore ]; then
  # A new key can't update apps signed with the old one.
  [ -z "${CI:-}" ] || { echo "The SKYCORD_KEYSTORE secret is missing" >&2; exit 1; }
  "$JAVA_HOME/bin/keytool" -genkeypair -keystore skycord.keystore -storetype PKCS12 -storepass skycord -keypass skycord \
    -alias skycord -keyalg RSA -keysize 2048 -validity 10000 -dname CN=Skycord 2>/dev/null
fi

# Our JavaScript, the starter plugins and our loader go into one small module APK.
[ -d core/node_modules ] || (cd core && npm ci --no-audit --no-fund)
(cd core && node build.mjs ${DEV:+dev})
cp -r native/assets "$W/assets"; cp core/dist/core.js "$W/assets/"
cp core/node_modules/@babel/standalone/babel.min.js "$W/assets/babel.js"
node tools/starters.mjs > "$W/assets/starters.json"
JAR=$SDK/platforms/android-35/android.jar
"$JAVA_HOME/bin/javac" -nowarn --release 11 -cp "$JAR:tools/xposed-api.jar" -d "$W/loader" $(find native/src -name '*.java') 2>&1 | grep -v '^warning\|^Note\|^1 warning' || true
"$BT/d8" --release --min-api 28 --lib "$JAR" --classpath tools/xposed-api.jar --output "$W/dex" $(find "$W/loader" -name '*.class')
MOD=$W/loader.apk
"$BT/aapt2" link -I "$JAR" --manifest native/AndroidManifest.xml -A "$W/assets" -o "$MOD"
(cd "$W/dex" && zip -q ../loader.apk classes.dex)
"$BT/apksigner" sign --ks skycord.keystore --ks-pass pass:skycord "$MOD"

"$JAVA_HOME/bin/javac" -cp tools/lspatch.jar -d "$W/cls" tools/RenameManifest.java
# Discord comes in four parts. One merged APK installs with a tap.
"$JAVA_HOME/bin/java" -jar tools/apkeditor.jar m -i discord -o "$W/Skycord.zip" > "$W/merge.log" 2>&1 || { cat "$W/merge.log" >&2; exit 1; }
unzip -qo "$W/Skycord.zip" AndroidManifest.xml -d "$W"
"$JAVA_HOME/bin/java" -cp "tools/lspatch.jar:$W/cls" RenameManifest "$W/AndroidManifest.xml" "$W/new.xml" "$PKG" "$LABEL"
mv "$W/new.xml" "$W/AndroidManifest.xml"
(cd "$W" && zip -q Skycord.zip AndroidManifest.xml)
"$BT/zipalign" -f -P 16 4 "$W/Skycord.zip" "$W/apk/Skycord.apk"
"$BT/apksigner" sign --ks skycord.keystore --ks-pass pass:skycord "$W/apk/Skycord.apk"
"$JAVA_HOME/bin/java" -jar tools/lspatch.jar "$W/apk/Skycord.apk" -o "$OUT" -l 2 -f ${DEV:+-d} -m "$MOD" -k skycord.keystore skycord skycord skycord 2>&1 | grep -v '^WARNING' | tail -5
mv "$OUT"/*.apk "$OUT/Skycord.apk"
rm -rf "$W"; ls -la "$OUT"
[ "${1:-}" = --install ] && adb install -r "$OUT/Skycord.apk"
exit 0
