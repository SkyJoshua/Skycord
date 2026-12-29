export interface Entry { time: number; level: "info" | "warn" | "error"; text: string; }
export const entries: Entry[] = [];

const show = (v: any) => {
    if (typeof v === "string") return v;
    if (v instanceof Error) return v.stack || String(v);
    try { return JSON.stringify(v) ?? String(v); } catch { return String(v); }
};

function add(level: Entry["level"], args: any[]) {
    entries.push({ time: Date.now(), level, text: args.map(show).join(" ") });
    if (entries.length > 300) entries.shift();
    (console as any)[level]?.("[Skycord]", ...args);
}

export const logger = {
    log: (...a: any[]) => add("info", a),
    info: (...a: any[]) => add("info", a),
    debug: (...a: any[]) => add("info", a),
    trace: (...a: any[]) => add("info", a),
    verbose: (...a: any[]) => add("info", a),
    warn: (...a: any[]) => add("warn", a),
    error: (...a: any[]) => add("error", a),
};
