# Skycord

A modded Discord for Android with a plugin page you can upload your own plugins to.

Not made by or connected to Discord. Modified clients break Discord's terms of service, so use it at your own risk.

## Install

1. Download `Skycord.apk` from [Releases](../../releases/latest).
2. Open it, and allow your browser or file manager to install apps if Android asks.

It installs next to the normal Discord app. Needs a 64-bit ARM phone with Android 9 or newer.

## Plugins

Open Settings, then Plugins. You can upload a `.js` file, or a `.zip` with a `manifest.json`, or add one from a link. Vendetta and Bunny plugins work too, unless Discord changed something they use.

```js
// @name My plugin
// @description What it does
// @author You
// @type fix
module.exports = {
    onLoad() { vendetta.ui.toasts.showToast("Hello"); },
    onUnload() {},
};
```

`@type` is `fix` or `feature`, and decides which list it shows under.

## Build

Needs Node, Java 21 and the Android SDK (build tools 36.0.0, platform 35).

- `./build.sh --install` builds Skycord and installs it over USB.
- `SKYCORD_DEV=1 ./build.sh --install` builds "Skycord Dev", a separate app for testing.

On GitHub, every push to `main` is built. To make a release, raise `version` in `core/config.json`. To move to a newer Discord, change `discord` there.

## Credits

Uses [LSPatch](https://github.com/JingMatrix/LSPatch) to load into Discord, and [APKEditor](https://github.com/REAndroid/APKEditor) to join its split APKs into one.
