import { apiFor } from "./api";
import { compile } from "./compile";
import { data, readJson } from "./data";
import { removeFiles, saveSoon } from "./files";
import { logger } from "./log";
import { createStorage, fileStorage } from "./storage";

export type Kind = "feature" | "fix";
export interface Manifest { name: string; description?: string; authors?: { name: string; }[]; version?: string; main?: string; vendetta?: { icon?: string; }; }
/** What is saved in plugins/<id>/plugin.json. */
interface Meta { manifest: Manifest; enabled: boolean; kind: Kind; link?: string; hash: string; }
export interface Plugin extends Meta { id: string; /** Compiled. */ code: string; storage: any; running?: any; error?: string; /** Discord functions it tried to patch that this version lacks. */ missing: string[]; }

export const plugins = new Map<string, Plugin>();
/** Changes whenever a plugin does, for screens to watch. */
export const changes = createStorage({ count: 0 }, () => { });
const starterHashes = fileStorage<Record<string, string>>("starters.json", {});

export function hash(text: string) {
    let a = 0x811c9dc5, b = 0x1b873593;
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x5bd1e995); }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
export const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "plugin-" + hash(name);

const folder = (id: string) => `plugins/${id}/`;
const metaOf = ({ manifest, enabled, kind, link, hash }: Plugin): Meta => ({ manifest, enabled, kind, link, hash });
function saveMeta(p: Plugin) {
    saveSoon(folder(p.id) + "plugin.json", () => JSON.stringify(metaOf(p)));
    changes.count++;
}

export function start(p: Plugin) {
    if (p.running) return;
    p.error = undefined;
    p.missing = [];
    try {
        const module = { exports: {} as any };
        let result = (0, eval)(p.code)(apiFor(p), module, module.exports);
        if (typeof result === "function") result = result();
        if (!result || typeof result !== "object") result = module.exports;
        const running = result.default ?? result;
        p.running = running;
        running.onLoad?.();
    } catch (e: any) {
        p.error = String(e?.message ?? e);
        logger.error(`${p.manifest.name} failed to start:`, e);
        stop(p);
    }
}

export function stop(p: Plugin) {
    const running = p.running;
    p.running = undefined;
    try { running?.onUnload?.(); } catch (e) { logger.error(`${p.manifest.name} failed to stop:`, e); }
}

export function setEnabled(p: Plugin, on: boolean) {
    p.enabled = on;
    if (on) start(p); else { stop(p); p.error = undefined; }
    saveMeta(p);
}
export function setKind(p: Plugin, kind: Kind) { p.kind = kind; saveMeta(p); }

export async function remove(p: Plugin) {
    stop(p);
    plugins.delete(p.id);
    changes.count++;
    await removeFiles(folder(p.id));
}

export interface Source { manifest: Manifest; code: string; link?: string; kind?: Kind; }
interface Ready extends Source { compiled: string; hash: string; }

/** Installs a plugin, or replaces the one with the same name and keeps its settings. */
export async function install(s: Source) { return put({ ...s, compiled: await compile(s.code), hash: hash(s.code) }); }

function put(s: Ready, enabled = true, run = true) {
    const id = slug(s.manifest.name), old = plugins.get(id);
    if (old) stop(old);
    const p: Plugin = {
        id, manifest: s.manifest, code: s.compiled, link: s.link, hash: s.hash,
        kind: old?.kind ?? s.kind ?? "feature", enabled: old?.enabled ?? enabled,
        missing: [],
        storage: old?.storage ?? fileStorage(folder(id) + "storage.json", {}),
    };
    plugins.set(id, p);
    saveSoon(folder(id) + "index.js", () => p.code);
    saveMeta(p);
    if (run && p.enabled) start(p);
    return p;
}

const dirname = (path: string) => path.replace(/[^/]*$/, "");

/** Reads a picked file: one .js file, or a .zip with manifest.json. */
export function readPicked({ name, files }: { name: string; files: Record<string, string>; }): Source {
    const manifestPath = Object.keys(files).filter(p => /(^|\/)manifest\.json$/.test(p)).sort((a, b) => a.length - b.length)[0];
    if (manifestPath) {
        const manifest: Manifest = JSON.parse(files[manifestPath]);
        const main = dirname(manifestPath) + (manifest.main ?? "index.js").replace(/^\.\//, "");
        if (!manifest.name) throw new Error("manifest.json has no name");
        if (!files[main]) throw new Error(`${main} is missing from the zip`);
        return { manifest, code: files[main] };
    }
    const scripts = Object.keys(files).filter(p => p.endsWith(".js"));
    if (scripts.length !== 1) throw new Error(scripts.length ? "The zip needs a manifest.json" : "Pick a .js or .zip file");
    return fromScript(files[scripts[0]], scripts[0].replace(/^.*\//, "") === "index.js" ? name : scripts[0].replace(/^.*\//, ""));
}

// A lone script can describe itself in comments, such as: // @name My plugin
function fromScript(code: string, file: string): Source {
    const tag = (key: string) => code.match(new RegExp(`^\\s*(?://|\\*)\\s*@${key}\\s+(.+)$`, "m"))?.[1].trim();
    const author = tag("author");
    return {
        code, kind: /^fix/i.test(tag("type") ?? "") ? "fix" : "feature",
        manifest: {
            name: tag("name") ?? file.replace(/\.(js|zip)$/i, ""), description: tag("description"), version: tag("version"),
            authors: author ? [{ name: author }] : [], vendetta: { icon: tag("icon") },
        },
    };
}

async function getText(url: string) {
    const r = await fetch(url, { cache: "no-store" } as any);
    if (!r.ok) throw new Error(`${url} answered ${r.status}`);
    return r.text();
}

export async function fromLink(link: string): Promise<Source> {
    link = link.trim();
    if (!/^https?:\/\//.test(link)) throw new Error("That isn't a link");
    if (/\.js(\?.*)?$/.test(link)) return { ...fromScript(await getText(link), link.replace(/\?.*$/, "").replace(/^.*\//, "")), link };
    if (!link.endsWith("/")) link += "/";
    let manifest: Manifest;
    try { manifest = JSON.parse(await getText(link + "manifest.json")); } catch (e: any) { throw new Error("No plugin found at that link: " + e.message); }
    if (!manifest.name) throw new Error("That plugin has no name");
    return { manifest, code: await getText(link + (manifest.main ?? "index.js")), link };
}

/** True if there was something new. */
export async function update(p: Plugin) {
    const next = await fromLink(p.link!);
    if (hash(next.code) === p.hash) return false;
    if (slug(next.manifest.name) !== p.id) throw new Error("The plugin at that link has a different name now");
    await install(next);
    return true;
}

export function startAll() {
    for (const path of Object.keys(data.files)) {
        const id = path.match(/^plugins\/([^/]+)\/plugin\.json$/)?.[1];
        if (!id) continue;
        const code = data.files[folder(id) + "index.js"], meta = readJson<Meta | null>(path, null);
        if (!code || !meta?.manifest) continue;
        plugins.set(id, { ...meta, id, code, missing: [], storage: fileStorage(folder(id) + "storage.json", {}) });
    }
    // Starter plugins are added once. Later builds update them unless they were replaced or removed.
    for (const s of data.starters) {
        if (s.retired) continue;
        const mine = plugins.get(s.id), now = hash(s.code), before = starterHashes[s.id];
        if (before === now || (before && mine?.hash !== before)) continue;
        starterHashes[s.id] = now;
        const parent = !before && !mine && s.from ? plugins.get(s.from.id) : undefined;
        const p = put({ ...s, compiled: s.code, hash: now }, parent ? parent.enabled && parent.storage[s.from!.on] !== false : s.enabled, false);
        if (parent) for (const key of s.from!.keys) if (parent.storage[key] !== undefined) p.storage[key] = parent.storage[key];
    }
    // Ones the user replaced with their own copy stay.
    for (const { id, retired } of data.starters) {
        const old = plugins.get(id), before = starterHashes[id];
        if (!retired || !before) continue;
        delete starterHashes[id];
        if (old?.hash === before) remove(old).catch(e => logger.error(`${id} was not removed:`, e));
    }
    if (data.safeMode) return logger.warn("Safe mode: plugins were not started");
    for (const p of plugins.values()) if (p.enabled) start(p);
}
