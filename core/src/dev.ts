import { data } from "./data";

// Test builds only: lets tools/eval.mjs run code over USB (adb reverse tcp:9090).
export function connectDev() {
    if (!data.dev) return;
    const ws = new WebSocket("ws://localhost:9090");
    (globalThis as any).__skyDebugSend = (s: string) => ws.send(s);
    ws.onmessage = (e: any) => { (0, eval)(e.data); };
    ws.onerror = () => { };
    ws.onclose = () => { setTimeout(connectDev, 1000); };
}
