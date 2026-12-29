import { find, findByProps, findByStoreName } from "./find";

export let React: any, RN: any, jsxRuntime: any;

/** Discord's own building blocks (rows, buttons, text and so on). */
let design: any;
export const ui = () => design ??= findByProps("TableRow", "Button", "Text");
export const actionSheets = () => findByProps("openLazy", "hideActionSheet");

export function initCommon() {
    React = findByProps("createElement", "useState", "Component");
    RN = findByProps("AppRegistry", "NativeModules", "View");
    jsxRuntime = findByProps("jsx", "jsxs", "Fragment");
    const g = globalThis as any;
    // Many plugins expect these to be global.
    g.React ??= React;
    g.ReactNative ??= RN;
}

const lazy = (sources: Record<string, () => any>) => {
    const out: any = {};
    for (const key of Object.keys(sources)) Object.defineProperty(out, key, {
        configurable: true, enumerable: true,
        get() { const value = sources[key](); Object.defineProperty(out, key, { value, enumerable: true, configurable: true, writable: true }); return value; },
    });
    return out;
};

export const color = (name: string): string => {
    const tokens = findByProps("colors", "unsafe_rawColors", "internal");
    const theme = findByStoreName("ThemeStore")?.theme ?? "dark";
    const token = tokens.colors[name];
    return token ? tokens.internal.resolveSemanticColor(theme, token) : "#FFFFFF";
};

// Old plugins make style sheets out of theme colours. Look each one up for the current theme.
function themedStyles(styles: any) {
    const internal = findByProps("colors", "unsafe_rawColors", "internal").internal;
    const theme = findByStoreName("ThemeStore")?.theme ?? "dark";
    const fix = (v: any) => { try { return v && typeof v === "object" ? internal.resolveSemanticColor(theme, v) : v; } catch { return v; } };
    const out: any = {};
    for (const name of Object.keys(styles)) {
        out[name] = {};
        for (const key of Object.keys(styles[name])) out[name][key] = /color/i.test(key) ? fix(styles[name][key]) : styles[name][key];
    }
    return out;
}

export const metroCommon = lazy({
    React: () => React,
    ReactNative: () => RN,
    constants: () => findByProps("Fonts", "Permissions"),
    channels: () => findByProps("getVoiceChannelId"),
    i18n: () => findByProps("intl", "t"),
    url: () => findByProps("openURL", "openDeeplink") ?? { openURL: (u: string) => RN.Linking.openURL(u), openDeeplink: (u: string) => RN.Linking.openURL(u) },
    toasts: () => find(m => typeof m.open === "function" && typeof m.close === "function" && Object.keys(m).length === 2 && !m.startDrag),
    stylesheet: () => ({ ...findByProps("createStyles", "createStyleProperties"), createThemedStyleSheet: themedStyles }),
    clipboard: () => findByProps("setString", "getString"),
    assets: () => findByProps("registerAsset", "getAssetByID"),
    invites: () => findByProps("acceptInviteAndTransitionToInviteChannel"),
    commands: () => findByProps("getBuiltInCommands"),
    navigation: () => findByProps("pushLazy"),
    navigationStack: () => findByProps("createStackNavigator"),
    NavigationNative: () => findByProps("NavigationContainer", "useNavigation"),
    Flux: () => findByProps("connectStores"),
    FluxDispatcher: () => findByProps("_interceptors"),
    messageUtil: () => findByProps("sendBotMessage"),
    moment: () => findByProps("isMoment"),
    chroma: () => findByProps("brewer"),
    lodash: () => findByProps("forEachRight"),
    util: () => findByProps("inspect", "isNullOrUndefined"),
});
