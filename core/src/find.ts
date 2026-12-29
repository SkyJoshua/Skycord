import { data, readJson } from "./data";
import { logger } from "./log";
import { defined, loaded, paths, requireModule } from "./modules";

type Match = (exports: any) => boolean;

// Which modules answered each search last time, so later starts skip the full scan.
const saved = readJson<any>("cache/modules.json", null);
const VERSION = 1;
const cache: { bundle: string; version: number; hits: Record<string, number[]>; paths: Record<string, number>; assets: Record<string, number>; } =
    saved?.bundle === data.bundle && saved.version === VERSION ? saved : { bundle: data.bundle, version: VERSION, hits: {}, paths: {}, assets: {} };

/** Remembers which module holds a Discord image. -1 means this version doesn't have it. */
export const assetModules = () => cache.assets;
export function rememberAsset(name: string, assetId: number | undefined) {
    let id = -1;
    if (assetId !== undefined) for (const [mid, m] of loaded) if (m.exports === assetId) { id = mid; break; }
    cache.assets[name] = id;
    changed();
}

let save: (() => void) | undefined, timer: any;
export const setCacheWriter = (write: (text: string) => void) => { save = () => write(JSON.stringify(cache)); };
function changed() {
    if (timer) return;
    timer = setTimeout(() => { timer = undefined; save?.(); }, 3000);
}

let scanned = false;
export let scanTime = 0;
/** Runs every module Discord hasn't needed yet. Slow, so only when a search comes up empty. */
export function loadEverything() {
    if (scanned) return;
    scanned = true;
    const start = Date.now();
    const moment = findLoaded(m => typeof m.isMoment === "function" && typeof m.locale === "function");
    const locale = moment?.locale();
    for (const id of defined) if (!loaded.has(id)) requireModule(id);
    // Loading moment's language files also switches to them.
    if (locale) moment.locale(locale);
    scanTime = Date.now() - start;
    logger.log(`Loaded all ${defined.size} modules in ${scanTime} ms`);
    changed();
}

// Some modules are proxies that claim to have every property, so they would match any search.
const answersAll = (v: any) => v.__skycord_none !== undefined;

function pick(exports: any, match: Match, whole: boolean): any {
    if (exports == null || exports === globalThis || (typeof exports !== "object" && typeof exports !== "function")) return;
    try {
        const d = exports.default;
        if (d != null && (typeof d === "object" || typeof d === "function") && match(d) && !answersAll(d)) return whole ? exports : d;
    } catch { }
    try { if (match(exports) && !answersAll(exports)) return exports; } catch { }
}

const findLoaded = (match: Match) => {
    for (const m of loaded.values()) {
        const hit = pick(m.exports, match, false);
        if (hit !== undefined) return hit;
    }
};

/** `key` names the search so its answer can be remembered. */
export function search(match: Match, key?: string, whole = false, all = false): any[] {
    const out: any[] = [], ids: number[] = [];
    const remembered = key && cache.hits[key];
    if (remembered) {
        for (const id of remembered) {
            const hit = pick(requireModule(id), match, whole);
            if (hit !== undefined) out.push(hit);
        }
        if (out.length === remembered.length) return out;
        out.length = 0;
    }
    const scan = () => {
        for (const [id, m] of loaded) {
            const hit = pick(m.exports, match, whole);
            if (hit === undefined) continue;
            out.push(hit); ids.push(id);
            if (!all) return;
        }
    };
    if (all) loadEverything();
    scan();
    if (!out.length && !all && !scanned) { loadEverything(); scan(); }
    if (key) { cache.hits[key] = ids; changed(); }
    return out;
}

const props = (names: string[]): Match => m => names.every(n => m[n] !== undefined);
const named = (name: string): Match => m => m.name === name;
const displayed = (name: string): Match => m => m.displayName === name;
const typeNamed = (name: string): Match => m => m.type?.name === name;
const store = (name: string): Match => m => typeof m.getName === "function" && m.getName.length === 0 && m.getName() === name;

export const find = (match: Match) => search(match)[0];
export const findAll = (match: Match) => search(match, undefined, false, true);
export const findByProps = (...p: string[]) => search(props(p), "p:" + p.join())[0];
export const findByPropsAll = (...p: string[]) => search(props(p), "P:" + p.join(), false, true);
export const findByName = (n: string, value = true) => search(named(n), "n:" + n, !value)[0];
export const findByNameAll = (n: string, value = true) => search(named(n), "N:" + n, !value, true);
export const findByDisplayName = (n: string, value = true) => search(displayed(n), "d:" + n, !value)[0];
export const findByDisplayNameAll = (n: string, value = true) => search(displayed(n), "D:" + n, !value, true);
export const findByTypeName = (n: string, value = true) => search(typeNamed(n), "t:" + n, !value)[0];
export const findByTypeNameAll = (n: string, value = true) => search(typeNamed(n), "T:" + n, !value, true);
export const findByStoreName = (n: string) => search(store(n), "s:" + n)[0];

/** Finds a module by its path in Discord's source. */
export function findByPath(path: string): any {
    let id = paths.get(path) ?? cache.paths[path];
    if (id === undefined) { loadEverything(); id = paths.get(path) ?? -1; }
    if (cache.paths[path] !== id) { cache.paths[path] = id; changed(); }
    return id < 0 ? undefined : requireModule(id);
}
