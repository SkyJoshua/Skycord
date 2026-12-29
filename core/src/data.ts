export interface BootData {
    bundle: string;
    safeMode: boolean;
    /** Native parts that could not be set up. */
    problems: string[];
    dev: boolean;
    discordVersion: string;
    device: string;
    android: string;
    /** Everything in Skycord's folder, by path. */
    files: Record<string, string>;
    /** Plugins that come with Skycord, already compiled. */
    starters: { id: string; manifest: any; code: string; enabled: boolean; link?: string; kind: "feature" | "fix"; }[];
}
const g = globalThis as any;
export const data: BootData = g.__skycordData;
delete g.__skycordData;

export function readJson<T>(path: string, fallback: T): T {
    try { return path in data.files ? JSON.parse(data.files[path]) : fallback; } catch { return fallback; }
}
