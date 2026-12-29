import { data } from "./data";
import { logger } from "./log";
import { callNative } from "./native";

const pending = new Map<string, () => string>();
let timer: any;

function flush() {
    timer = undefined;
    for (const [path, text] of pending) callNative("write", path, data.files[path] = text()).catch(e => logger.error("Could not save " + path, e));
    pending.clear();
}

/** Saves shortly after the last change. */
export function saveSoon(path: string, text: () => string) {
    pending.set(path, text);
    timer ??= setTimeout(flush, 200);
}
export async function removeFiles(path: string) {
    for (const p of [...pending.keys()]) if (p.startsWith(path)) pending.delete(p);
    for (const p of Object.keys(data.files)) if (p.startsWith(path)) delete data.files[p];
    await callNative("remove", path);
}
export { flush };
