// Prints the plugins to build in, from recovered/ and plugins/. Neither folder is in the repo, so GitHub builds have none.
import { fixLoops } from "../core/compile.mjs";
import { existsSync, readdirSync, readFileSync } from "node:fs";
const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const slug = n => n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const out = [];
const recovered = new URL("../recovered", import.meta.url);
for (const dir of existsSync(recovered) ? readdirSync(recovered) : []) {
  const info = JSON.parse(read(`recovered/${dir}/info.json`)), id = slug(info.manifest.name);
  const mine = `plugins/${id === "skyaddons" ? "sky-addons" : id}/index.js`;
  const own = existsSync(new URL("../" + mine, import.meta.url)), code = read(own ? mine : `recovered/${dir}/index.js`);
  if (code.length < 100) continue; // Two were already dead downloads.
  // Must match wrappers() in core/src/compile.ts.
  const compiled = fixLoops(`((vendetta,module,exports)=>{return ${code.trim()}\n})`);
  const { hash, ...manifest } = info.manifest;
  out.push({ id, manifest, code: compiled, enabled: info.enabled, link: /^https:/.test(info.id) ? info.id : undefined, kind: "feature" });
}
console.log(JSON.stringify(out));
