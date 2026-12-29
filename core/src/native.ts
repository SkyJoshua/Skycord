import { findByProps } from "./find";

let reader: any;
function getReader() {
    const g = globalThis as any;
    return reader ??= g.nativeModuleProxy?.FileReaderModule ?? g.__turboModuleProxy?.("FileReaderModule")
        ?? findByProps("NativeModules")?.NativeModules?.FileReaderModule;
}

/** Calls a function in native/…/Calls.java. */
export async function callNative<T = void>(method: string, ...args: unknown[]): Promise<T> {
    const reply = JSON.parse(await getReader().readAsDataURL({ skycord: JSON.stringify({ method, args }) }));
    if (reply.error) throw new Error(reply.error);
    return reply.result;
}
