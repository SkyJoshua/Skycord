import { jsxRuntime } from "./common";
import { logger } from "./log";
import { after } from "./patcher";

const changes = new Map<string, (element: any) => any>();
let hooked = false;

/** Lets us wrap or replace a component by name wherever Discord draws it. */
export function onDraw(name: string, change: (element: any) => any) {
    changes.set(name, change);
    if (hooked) return;
    hooked = true;
    for (const key of ["jsx", "jsxs"]) after(key, jsxRuntime, ([type], element) => {
        const change = typeof type === "function" ? changes.get(type.name) : type?.type && changes.get(type.type.name);
        if (!change) return;
        try { return change(element); } catch (e) { logger.error("Could not change " + type.name, e); }
    });
}
