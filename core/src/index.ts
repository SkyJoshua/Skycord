import * as common from "./common";
import { data } from "./data";
import { connectDev } from "./dev";
import { saveSoon } from "./files";
import * as find from "./find";
import * as log from "./log";
import * as modules from "./modules";
import { callNative } from "./native";
import * as patcher from "./patcher";
import * as plugins from "./plugins";
import * as updates from "./updates";
import * as basics from "./ui/basics";
import { addLoginButtons } from "./ui/login";
import { upload } from "./ui/pluginPages";
import { addSettings } from "./ui/settings";
declare const __DEV_BUILD__: boolean;

// Each part starts on its own, so one that breaks on a new Discord version leaves the rest working.
function step(name: string, run: () => void) {
    const start = Date.now();
    try { run(); log.logger.log(`${name}: ${Date.now() - start} ms`); } catch (e) { log.logger.error(`${name} failed:`, e); }
}

modules.capture(() => {
    data.problems?.forEach(p => log.logger.error("Native setup:", p));
    step("Common modules", common.initCommon);
    find.setCacheWriter(text => saveSoon("cache/modules.json", () => text));
    step("Settings pages", addSettings);
    step("Login buttons", addLoginButtons);
    step("Toasts", basics.fixOldToasts);
    step("Plugins", plugins.startAll);
    // Tells the loader this start didn't crash.
    setTimeout(() => callNative("started").catch(() => { }), 8000);
    // Gives Discord time to draw its first screen.
    if (updates.canCheck()) setTimeout(() => updates.checkForUpdate(), 6000);
    if (__DEV_BUILD__) {
        (globalThis as any).sky = { find, modules, log, patcher, callNative, common, plugins, basics, data, upload, updates };
        connectDev();
    }
});
