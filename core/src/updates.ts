import { RN } from "./common";
import { logger } from "./log";
import { fileStorage } from "./storage";
import { confirm, toast } from "./ui/basics";

declare const __CONFIG__: { version: string; repo: string; };
const config = __CONFIG__;
export const VERSION = config.version;
/** Off in builds that don't come from a GitHub repo. */
export const canCheck = () => !!config.repo;
const LATEST = `https://api.github.com/repos/${config.repo}/releases/latest`;
const saved = fileStorage<{ skipped?: string; }>("updates.json", {});

export function isNewer(tag: string, than = VERSION) {
    const parts = (v: string) => (v.match(/\d+/g) ?? []).map(Number);
    const a = parts(tag), b = parts(than);
    for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
    return false;
}

/** Shows a popup if GitHub has a newer release. `asked` is true when the user pressed the button. */
export async function checkForUpdate(asked = false, url = LATEST) {
    try {
        const r = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
        // GitHub answers 404 when a repo has no releases yet.
        const release = r.status === 404 ? null : await r.json();
        if (release && !release.tag_name) throw new Error(release.message ?? `GitHub answered ${r.status}`);
        if (!release || !isNewer(release.tag_name)) { if (asked) toast("You have the newest version"); return; }
        if (!asked && saved.skipped === release.tag_name) return;
        const notes = (release.body ?? "").trim();
        confirm({
            title: "Skycord update available",
            content: `Version ${release.tag_name.replace(/^v/, "")} is out. You have ${VERSION}.${notes ? "\n\n" + (notes.length > 400 ? notes.slice(0, 400) + "…" : notes) : ""}`,
            confirmText: "Download", onConfirm: () => RN.Linking.openURL(release.html_url),
            secondaryConfirmText: "Skip this version", onConfirmSecondary: () => { saved.skipped = release.tag_name; },
            cancelText: "Later",
        });
    } catch (e: any) {
        logger.warn("Update check failed:", e);
        if (asked) toast("Couldn't check for updates");
    }
}
