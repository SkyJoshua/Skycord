import { readJson } from "./data";
import { saveSoon } from "./files";
import { React } from "./common";

const listenersOf = new WeakMap<object, Set<() => void>>();
const rawOf = new WeakMap<object, any>();
const raw = (v: any) => rawOf.get(v) ?? v;
const isPlain = (v: any) => Array.isArray(v) || (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype);

/** An object that reports every change made to it, however deep. */
export function createStorage<T extends object>(target: T, onChange: () => void): T {
    const listeners = new Set<() => void>(), made = new WeakMap<object, any>();
    const changed = () => { onChange(); listeners.forEach(l => l()); };
    const wrap = (obj: any): any => {
        let proxy = made.get(obj);
        if (proxy) return proxy;
        proxy = new Proxy(obj, {
            get(t, k) { const v = t[k]; return isPlain(v) ? wrap(v) : v; },
            set(t, k, v) { t[k] = raw(v); changed(); return true; },
            deleteProperty(t, k) { delete t[k]; changed(); return true; },
        });
        made.set(obj, proxy);
        rawOf.set(proxy, obj);
        listenersOf.set(proxy, listeners);
        return proxy;
    };
    return wrap(target);
}

export function fileStorage<T extends object>(path: string, fallback: T): T {
    const value = readJson(path, fallback);
    return createStorage(value, () => saveSoon(path, () => JSON.stringify(value)));
}

/** Redraws the component whenever the storage changes. */
export function useStorage<T extends object>(storage: T): T {
    const [, update] = React.useReducer((x: number) => x + 1, 0);
    React.useEffect(() => {
        const l = listenersOf.get(storage);
        l?.add(update);
        return () => { l?.delete(update); };
    }, [storage]);
    return storage;
}
