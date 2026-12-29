import { logger } from "./log";

type Before = (this: any, args: any[]) => any;
type After = (this: any, args: any[], result: any) => any;
type Instead = (this: any, args: any[], original: (...a: any[]) => any) => any;
interface Patched { original: any; replacement: any; own: boolean; before: Set<Before>; instead: Set<Instead>; after: Set<After>; }

const patched = new WeakMap<object, Map<PropertyKey, Patched>>();

function put(target: any, name: PropertyKey, value: any) {
    try { target[name] = value; } catch { }
    if (target[name] === value) return;
    const d = Object.getOwnPropertyDescriptor(target, name);
    Object.defineProperty(target, name, { value, writable: true, configurable: true, enumerable: d?.enumerable ?? true });
}

function install(target: any, name: PropertyKey): Patched {
    const original = target[name];
    if (typeof original !== "function") throw new Error(`Can't patch ${String(name)}: not a function`);
    const p: Patched = { original, replacement: null, own: Object.prototype.hasOwnProperty.call(target, name), before: new Set(), instead: new Set(), after: new Set() };

    // A broken callback is skipped, so one plugin can't take Discord down with it.
    const guard = (run: () => any) => { try { return run(); } catch (e) { logger.error(`Patch on ${String(name)} failed:`, e); } };

    const replacement = function (this: any, ...args: any[]) {
        const self = this, target = new.target;
        for (const cb of [...p.before]) {
            const r = guard(() => cb.call(self, args));
            if (Array.isArray(r)) args = r;
        }
        let call = (...a: any[]) => target ? Reflect.construct(original, a, target as any === replacement ? original : target) : original.apply(self, a);
        for (const cb of p.instead) {
            const next = call;
            call = (...a: any[]) => cb.call(self, a, next);
        }
        let result = call(...args);
        for (const cb of [...p.after]) {
            const r = guard(() => cb.call(self, args, result));
            if (r !== undefined) result = r;
        }
        return result;
    };
    // Keeps statics, the prototype, the name and toString looking like the original.
    Object.setPrototypeOf(replacement, Object.getPrototypeOf(original));
    for (const key of Reflect.ownKeys(original)) {
        try { Object.defineProperty(replacement, key, Object.getOwnPropertyDescriptor(original, key)!); } catch { }
    }
    replacement.prototype = original.prototype;
    p.replacement = replacement;
    put(target, name, replacement);
    if (target[name] !== replacement) throw new Error(`Can't patch ${String(name)}: read-only`);
    return p;
}

function add(kind: "before" | "instead" | "after") {
    return (name: PropertyKey, target: any, callback: any, once = false): (() => boolean) => {
        if (!target) throw new Error(`Can't patch ${String(name)}: nothing to patch`);
        let names = patched.get(target);
        if (!names) patched.set(target, names = new Map());
        let p = names.get(name);
        if (!p) names.set(name, p = install(target, name));
        const cb = function (this: any, ...a: any[]) {
            if (once) remove();
            return callback.apply(this, a);
        };
        const set = p[kind] as Set<any>, entry = p;
        set.add(cb);
        const remove = () => {
            if (!set.delete(cb)) return false;
            if (!entry.before.size && !entry.instead.size && !entry.after.size && target[name] === entry.replacement) {
                if (entry.own) put(target, name, entry.original); else delete target[name];
                names!.delete(name);
            }
            return true;
        };
        return remove;
    };
}

export const before = add("before") as (name: PropertyKey, target: any, cb: Before, once?: boolean) => () => boolean;
export const instead = add("instead") as (name: PropertyKey, target: any, cb: Instead, once?: boolean) => () => boolean;
export const after = add("after") as (name: PropertyKey, target: any, cb: After, once?: boolean) => () => boolean;
