// node test.mjs: checks the parts of the core that don't need a phone, against a tiny fake Metro.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { build } from "esbuild";
const calls = [], babel = readFileSync(createRequire(import.meta.url).resolve("@babel/standalone/babel.min.js"), "utf8");
globalThis.nativeModuleProxy = { FileReaderModule: { async readAsDataURL({ skycord }) {
  const c = JSON.parse(skycord); calls.push(c); return JSON.stringify({ result: c.method === "asset" ? babel : null });
} } };
const starter = (id, code, enabled = true) => ({ id, manifest: { name: id }, code: `((vendetta,module,exports)=>{return ${code}\n})`, enabled, kind: "feature" });
globalThis.__skycordData = { bundle: "1", safeMode: false, files: {
  "plugins/mine/plugin.json": JSON.stringify({ manifest: { name: "mine" }, enabled: true, kind: "fix", hash: "x" }),
  "plugins/mine/index.js": "((vendetta,module,exports)=>{return {onLoad(){vendetta.plugin.storage.runs=(vendetta.plugin.storage.runs||0)+1}}\n})",
  "plugins/mine/storage.json": '{"runs":4}',
  "starters.json": '{"old":"h1","edited":"h1"}', "plugins/old/storage.json": '{"on_a":true,"on_b":false,"colour":"red"}',
  ...Object.fromEntries(["old", "edited", "uploaded"].flatMap(id => [[`plugins/${id}/plugin.json`, JSON.stringify({ manifest: { name: id }, enabled: true, kind: "feature", hash: id === "edited" ? "h2" : "h1" })], [`plugins/${id}/index.js`, "((vendetta,module,exports)=>{return {}\n})"]])),
}, starters: [starter("good", "{onLoad(){globalThis.goodRan=true}}"), starter("bad", "{onLoad(){throw new Error('nope')}}"), starter("off", "{onLoad(){globalThis.offRan=true}}", false),
  { ...starter("a", "{}"), from: { id: "old", on: "on_a", keys: ["colour", "size"] } }, { ...starter("b", "{}"), from: { id: "old", on: "on_b", keys: [] } },
  ...["old", "edited", "uploaded", "never"].map(id => ({ id, retired: true }))] };
const { outputFiles } = await build({ stdin: { contents: `export * as m from "./src/modules"; export * as f from "./src/find"; export * as p from "./src/patcher"; export * as s from "./src/storage"; export * as pl from "./src/plugins"; export * as c from "./src/compile"; export * as t from "./src/tree"; export * as u from "./src/updates";`, resolveDir: import.meta.dirname }, bundle: true, write: false, format: "iife", globalName: "core", target: "es2020", define: { __CONFIG__: '{"version":"1.0.0","repo":""}' } });
const { m, f, p, s, pl, c, t, u } = (0, eval)(outputFiles[0].text + ";core");
let n = 0; const test = async (name, run) => { await run(); n++; console.log("ok  " + name); };

await test("captures modules, finds them, skips wildcard proxies", () => {
  let ready = 0; m.capture(() => ready++);
  const defs = new Map(), mods = new Map();
  const r = id => { if (mods.has(id)) return mods.get(id).exports; const mod = { exports: {} }; mods.set(id, mod); defs.get(id)(globalThis, r, r, r, mod, mod.exports, []); return mod.exports; };
  globalThis.__d = (fn, id) => defs.set(id, fn); globalThis.__r = r;
  const d = (id, fn) => globalThis.__d((_g, req, _a, _b, mod) => fn(mod, req), id);
  d(1, mod => { mod.exports = new Proxy({}, { get: () => 1 }); });
  d(2, mod => { mod.exports = { fileFinishedImporting() { } }; });
  d(3, (mod, req) => { mod.exports = { default: { alpha: 1, beta: 2 } }; req(2).fileFinishedImporting("a/Three.tsx"); });
  d(4, (mod, req) => { mod.exports = { default: function Named() { } }; req(2).fileFinishedImporting("a/Four.tsx"); });
  d(5, () => { throw new Error("broken module"); });
  d(6, mod => { mod.exports = { default: { getName: () => "UserStore" } }; });
  for (let i = 100; i < 160; i++) d(i, mod => { mod.exports = i; });
  d(0, (_, req) => { req(1); req(2); req(3); for (let i = 100; i < 160; i++) req(i); });
  globalThis.__r(0);
  assert.equal(ready, 1);
  assert.equal(f.findByProps("alpha", "beta").alpha, 1);
  assert.equal(f.findByName("Named").name, "Named");
  assert.ok(f.findByName("Named", false).default);
  assert.ok(f.findByStoreName("UserStore"));
  assert.equal(f.findByProps("doesNotExist"), undefined);
  assert.equal(f.findByPath("a/Four.tsx").default.name, "Named");
  assert.equal(f.findByPath("a/Nope.tsx"), undefined);
});
await test("patches: before, instead, after, order, errors, removal", () => {
  const o = { add(a, b) { return a + b + (this === o ? 0 : 1000); } }, original = o.add;
  const u = [p.before("add", o, a => [a[0] * 2, a[1]]), p.after("add", o, (_, r) => r + 1), p.instead("add", o, (a, next) => next(...a) * 10), p.after("add", o, () => { throw new Error("ignored"); })];
  assert.equal(o.add(1, 2), 41);
  u.forEach(x => assert.equal(x(), true)); assert.equal(u[0](), false);
  assert.equal(o.add, original);
  class A { constructor(x) { this.x = x; } get() { return this.x; } } const h = { A };
  const un = p.after("A", h, (_, r) => { r.y = 1; }); const a = new h.A(5);
  assert.deepEqual([a.get(), a.y, a instanceof A, h.A.name], [5, 1, true, "A"]); un(); assert.equal(h.A, A);
  const child = Object.create({ go: () => 1 }); p.after("go", child, () => 2)(); assert.equal(Object.hasOwn(child, "go"), false);
  assert.throws(() => p.before("x", undefined, () => { })); assert.throws(() => p.before("x", {}, () => { }));
});
await test("storage reports nested changes and stays plain", () => {
  let hits = 0; const raw = { a: { b: [1] } }, st = s.createStorage(raw, () => hits++);
  st.a.b.push(2); st.c = st.a; delete st.a; assert.ok(hits >= 3);
  assert.equal(JSON.stringify(raw), '{"c":{"b":[1,2]}}');
});
await test("starts plugins, isolates a broken one, keeps settings", async () => {
  pl.startAll(); const get = id => pl.plugins.get(id);
  assert.ok(globalThis.goodRan); assert.equal(globalThis.offRan, undefined);
  assert.equal(get("bad").error, "nope"); assert.equal(get("bad").running, undefined);
  assert.equal(get("mine").storage.runs, 5);
  assert.deepEqual([get("a").enabled, get("b").enabled, get("a").storage.colour, "size" in get("a").storage], [true, false, "red", false]);
  assert.deepEqual(["old", "edited", "uploaded", "never"].map(id => pl.plugins.has(id)), [false, true, true, false]);
  assert.ok(calls.some(x => x.method === "remove" && x.args[0] === "plugins/old/"));
  await new Promise(r => setTimeout(r, 400));
  const saved = Object.fromEntries(calls.filter(x => x.method === "write").map(x => x.args));
  assert.equal(saved["plugins/mine/storage.json"], '{"runs":5}'); assert.ok(saved["plugins/good/index.js"] && saved["starters.json"]);
});
await test("reads .js and .zip uploads", () => {
  const a = pl.readPicked({ name: "cool.js", files: { "cool.js": "// @name Cool Thing\n// @type fix\n// @author Me\nmodule.exports = {}" } });
  assert.deepEqual([a.manifest.name, a.kind, a.manifest.authors[0].name], ["Cool Thing", "fix", "Me"]);
  assert.equal(pl.readPicked({ name: "x (1).js", files: { "x (1).js": "({})" } }).manifest.name, "x (1)");
  const z = pl.readPicked({ name: "z.zip", files: { "p/manifest.json": '{"name":"Z","main":"./src/i.js"}', "p/src/i.js": "({})" } });
  assert.equal(z.manifest.name, "Z");
  assert.throws(() => pl.readPicked({ name: "a.png", files: { "a.png": "" } })); assert.throws(() => pl.readPicked({ name: "z", files: { "manifest.json": '{"name":"Z"}' } }));
});
await test("compiles every plugin style, rewrites loops, rejects bad code", async () => {
  const run = async code => { const mod = { exports: {} }; const r = (0, eval)(await c.compile(code))({}, mod, mod.exports); return r ?? mod.exports; };
  assert.equal((await run("// hi\n(() => ({ a: 1 }))();")).a, 1);
  assert.equal((await run("({ a: 2 })")).a, 2); assert.equal((await run("{ a: 3, onLoad() {} }")).a, 3);
  assert.equal((await run('"use strict";\nconst x = 4;\nmodule.exports = { a: x };')).a, 4);
  const loop = await c.compile("(() => { const o = []; for (const i of [1, 2, 3]) o.push(() => i); return { r: o.map(x => x()) }; })()");
  assert.match(loop, /_loop/);
  await assert.rejects(c.compile("this is not code"), /isn't valid JavaScript/);
});
await test("installing again keeps settings and state; removing deletes", async () => {
  const a = await pl.install({ manifest: { name: "Again" }, code: "({})" }); a.storage.x = 1; pl.setEnabled(a, false);
  const b = await pl.install({ manifest: { name: "again" }, code: "({ v: 2 })" });
  assert.deepEqual([b.id, b.enabled, b.storage.x], ["again", false, 1]);
  await pl.remove(b); assert.equal(pl.plugins.has("again"), false); assert.ok(calls.some(x => x.method === "remove" && x.args[0] === "plugins/again/"));
});
await test("searches trees with cycles", () => { const a = { props: { children: [{ k: 1 }] } }; a.child = a; assert.equal(t.findInReactTree(a, x => x.k === 1).k, 1); assert.equal(t.findInReactTree(a, () => false), undefined); });
await test("compares versions", () => { assert.deepEqual([u.isNewer("v1.0.1", "1.0.0"), u.isNewer("1.10.0", "1.9.9"), u.isNewer("v1.0", "1.0.0"), u.isNewer("0.9", "1.0.0")], [true, true, false, false]); });
console.log(n + " passed"); process.exit(0);
