import { logger } from "./log";

const g = globalThis as any;
/** Modules that have run, by id. */
export const loaded = new Map<number, { exports: any; }>();
/** Every module id Discord has defined. */
export const defined = new Set<number>();
/** Source path → id. */
export const paths = new Map<string, number>();

type Listener = (exports: any, id: number) => void;
const listeners = new Set<Listener>();
let running = -1, metroRequire: (id: number) => any;

const isUsable = (e: any) => e != null && e !== g && (typeof e === "object" || typeof e === "function");

function finished(id: number, module: { exports: any; }) {
    loaded.set(id, module);
    const e = module.exports;
    if (!isUsable(e)) return;
    // Every Discord file ends by reporting its own path.
    if (paths.size === 0 && typeof e.fileFinishedImporting === "function") {
        const original = e.fileFinishedImporting;
        e.fileFinishedImporting = function (path: string) {
            if (running >= 0 && typeof path === "string") paths.set(path, running);
            return original.apply(this, arguments);
        };
    }
    for (const l of [...listeners]) try { l(e, id); } catch (err) { logger.error("Module listener failed:", err); }
}

function wrap(factory: Function, id: number) {
    return function (this: any, ...args: any[]) {
        const previous = running;
        running = id;
        try {
            factory.apply(this, args);
        } finally {
            running = previous;
        }
        finished(id, args[4]);
    };
}

/** Runs `cb` for the first module that matches, now or later. */
export function onModule(match: (exports: any) => boolean, cb: Listener) {
    const test: Listener = (e, id) => {
        let ok = false;
        try { ok = match(e); } catch { }
        if (!ok) return;
        listeners.delete(test);
        cb(e, id);
    };
    for (const [id, m] of loaded) if (isUsable(m.exports)) {
        let ok = false;
        try { ok = match(m.exports); } catch { }
        if (ok) return cb(m.exports, id);
    }
    listeners.add(test);
}

export function requireModule(id: number): any {
    const done = loaded.get(id);
    if (done) return done.exports;
    if (!metroRequire || !defined.has(id)) return undefined;
    // Without ErrorUtils Metro throws to us instead of showing Discord's crash screen.
    const errorUtils = g.ErrorUtils;
    g.ErrorUtils = undefined;
    try { return metroRequire(id); } catch { return undefined; } finally { g.ErrorUtils = errorUtils; }
}

/** Watches Discord's bundle define and start its modules. `ready` runs right after its entry point. */
export function capture(ready: () => void) {
    let define: any, started = false;
    const wrappedDefine = function (this: any, factory: any, id: number, ...rest: any[]) {
        defined.add(id);
        return define.call(this, typeof factory === "function" ? wrap(factory, id) : factory, id, ...rest);
    };
    Object.defineProperty(g, "__d", { configurable: true, enumerable: true, get: () => define && wrappedDefine, set: v => { define = v; } });

    let wrappedRequire: any;
    Object.defineProperty(g, "__r", {
        configurable: true, enumerable: true, get: () => wrappedRequire,
        set: v => {
            metroRequire = v;
            wrappedRequire = Object.assign(function (this: any, id: number) {
                const result = v.apply(this, arguments);
                // Module 0 is Discord itself. What runs before it only sets up React Native.
                if (!started && id === 0) {
                    started = true;
                    try { ready(); } catch (e) { logger.error("Skycord failed to start:", e); }
                }
                return result;
            }, v);
        },
    });
}
