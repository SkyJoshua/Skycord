import { metroCommon, React, RN, ui, jsxRuntime } from "./common";
import { registerCommand } from "./commands";
import { data } from "./data";
import * as f from "./find";
import { logger } from "./log";
import * as patcher from "./patcher";
import type { Plugin } from "./plugins";
import { createStorage, useStorage } from "./storage";
import { findInReactTree, findInTree } from "./tree";
import { ask, assetId, confirm, Safe, toast } from "./ui/basics";

const lazyObject = (make: () => any) => { let v: any; return () => v ??= make(); };

const forms = lazyObject(() => {
    const own = f.findByProps("Form", "FormSection", "FormRow") ?? {};
    // Newer Discord dropped a few of the old names.
    return { FormSwitch: RN.Switch, FormIcon: ({ source, style }: any) => <RN.Image source={source} style={[{ width: 24, height: 24, tintColor: "#B5BAC1" }, style]} />, ...own };
});

const components = lazyObject(() => ({
    get Forms() { return forms(); },
    get General() { return RN; },
    get Button() { return ui().Button; },
    get Alert() { return f.findByPath("design/components/AlertModal/native/AlertModal.native.tsx").AlertModal; },
    SafeAreaView: RN.SafeAreaView,
    ErrorBoundary: Safe,
    Search: ({ onChangeText, placeholder }: any) => <RN.TextInput onChangeText={onChangeText} placeholder={placeholder ?? "Search"} placeholderTextColor="#80848E" style={{ color: "#FFFFFF", padding: 12 }} />,
    Codeblock: ({ children, selectable, style }: any) => <RN.Text selectable={selectable} style={[{ fontFamily: "monospace", color: "#DBDEE1", backgroundColor: "#2B2D31", borderRadius: 8, padding: 12 }, style]}>{children}</RN.Text>,
    Summary: ({ children }: any) => children,
    HelpMessage: ({ children }: any) => <RN.Text style={{ color: "#B5BAC1", padding: 12 }}>{children}</RN.Text>,
}));

const tokens = () => f.findByProps("colors", "unsafe_rawColors", "internal");

const shared = lazyObject(() => ({
    patcher: { before: patcher.before, after: patcher.after, instead: patcher.instead },
    metro: {
        modules: undefined, common: metroCommon,
        find: f.find, findAll: f.findAll,
        findByProps: f.findByProps, findByPropsAll: f.findByPropsAll,
        findByName: f.findByName, findByNameAll: f.findByNameAll,
        findByDisplayName: f.findByDisplayName, findByDisplayNameAll: f.findByDisplayNameAll,
        findByTypeName: f.findByTypeName, findByTypeNameAll: f.findByTypeNameAll,
        findByStoreName: f.findByStoreName, findByFilePath: f.findByPath,
    },
    constants: {
        DISCORD_SERVER: "", GITHUB: "", PROXY_PREFIX: "https://vd-plugins.github.io/proxy",
        HTTP_REGEX: /^https?:\/\/(www\.)?[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_+.~#?&/=]*)$/,
        HTTP_REGEX_MULTI: /https?:\/\/(www\.)?[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_+.~#?&/=]*)/g,
    },
    utils: {
        findInReactTree, findInTree,
        safeFetch: async (input: any, options?: any, timeout = 10000) => {
            const stop = new AbortController(), timer = setTimeout(() => stop.abort(), timeout);
            try {
                const r = await fetch(input, { signal: stop.signal, ...options });
                if (!r.ok) throw new Error("Request returned non-ok");
                return r;
            } finally { clearTimeout(timer); }
        },
        unfreeze: (o: any) => Object.isFrozen(o) ? Object.assign({}, o) : o,
        without: (o: any, ...keys: string[]) => { const c = { ...o }; keys.forEach(k => delete c[k]); return c; },
    },
    debug: { connectToDebugger() { }, getDebugInfo: () => ({ discord: { version: data.discordVersion }, os: { name: "Android", version: data.android }, device: { model: data.device } }) },
    ui: {
        get components() { return components(); },
        toasts: { showToast: toast },
        alerts: {
            showConfirmationAlert: confirm, showInputAlert: ask,
            showCustomAlert: (component: any, props: any) => f.findByProps("openAlert", "dismissAlert").openAlert("skycord-custom", React.createElement(component, props)),
        },
        assets: { getAssetIDByName: assetId, getAssetByName: (n: string) => metroCommon.assets.getAssetByID(assetId(n)), getAssetByID: (id: number) => metroCommon.assets.getAssetByID(id) },
        get semanticColors() { return tokens().colors; },
        get rawColors() { return tokens().unsafe_rawColors; },
    },
    commands: { registerCommand },
    storage: { useProxy: useStorage, createProxy: (t: any = {}) => ({ proxy: createStorage(t, () => { }) }), wrapSync: (v: any) => v, awaitSyncWrapper: async () => { } },
    loader: { identity: undefined, config: {} },
    React, jsxRuntime,
}));

/** The object handed to a plugin. Same shape as Vendetta and Bunny, so their plugins work too. */
export function apiFor(plugin: Plugin) {
    const base = shared();
    const tag = `[${plugin.manifest.name}]`;
    const log: any = {};
    for (const key of Object.keys(logger)) log[key] = (...a: any[]) => (logger as any)[key](tag, ...a);
    // One hook that no longer exists shouldn't stop the rest of the plugin.
    const soft = (patch: any) => (name: PropertyKey, target: any, ...rest: any[]) => {
        try { return patch(name, target, ...rest); } catch (e) {
            plugin.missing.push(String(name));
            log.warn("Skipped a patch:", e);
            return () => false;
        }
    };
    return Object.create(base, {
        patcher: { enumerable: true, value: { before: soft(patcher.before), after: soft(patcher.after), instead: soft(patcher.instead) } },
        plugin: { enumerable: true, value: { id: plugin.id, manifest: plugin.manifest, storage: plugin.storage } },
        logger: { enumerable: true, value: log },
    });
}
