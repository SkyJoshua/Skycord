// Prints the plugins to build in, from plugins/. That folder isn't in the repo, so GitHub builds have none.
import { fixLoops } from "../core/compile.mjs";
import { existsSync, readdirSync, readFileSync } from "node:fs";
const at = p => new URL("../" + p, import.meta.url), list = p => existsSync(at(p)) ? readdirSync(at(p)) : [];
const slug = n => n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
// Where each one's settings were when they were all one plugin.
const from = {
  "staff-tags": ["staffTags", "useWordTags", "useRoleColor"], translate: ["translate", "translateTo"], "first-message": ["firstMessage"],
  "chat-timestamps": ["timestamps", "timeMode", "timeFormat", "timeSeparate", "timeDividers"], "timestamp-generator": ["timestampMaker", "timeButton"], "hide-gift-button": ["hideGift"],
};
const out = [];
for (const file of list("plugins").filter(f => f.endsWith(".js"))) {
  const code = readFileSync(at("plugins/" + file), "utf8"), tag = k => code.match(new RegExp(`^// @${k}\\s+(.+)$`, "m"))?.[1].trim();
  const id = slug(tag("name")), [on, ...keys] = from[id] ?? [];
  out.push({
    id, kind: tag("type") ?? "feature", enabled: true, from: on && { id: "skyaddons", on: "enabled_" + on, keys },
    manifest: { name: tag("name"), description: tag("description"), version: tag("version"), authors: [{ name: tag("author") }], vendetta: { icon: tag("icon") } },
    // Must match wrappers() in core/src/compile.ts.
    code: fixLoops(`((vendetta,module,exports)=>{\n${code.trim()}\n})`),
  });
}
for (const dir of list("old-plugins/recovered")) {
  const id = slug(JSON.parse(readFileSync(at(`old-plugins/recovered/${dir}/info.json`), "utf8")).manifest.name);
  // A remade plugin with the same name replaces the old one instead.
  if (!out.some(p => p.id === id)) out.push({ id, retired: true });
}
console.log(JSON.stringify(out));
