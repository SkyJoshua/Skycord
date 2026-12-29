// Saves the plugins installed in Bunny to ../recovered via its debugger (127.0.0.1:9090).
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const out = process.argv[2] ?? join(import.meta.dirname, "..", "recovered");
const TAG = "@@SKYDUMP@@";

const payload = `(() => {
  const send = o => globalThis.nativeLoggingHook("${TAG}" + JSON.stringify(o), 1);
  try {
    const all = globalThis.vendetta.plugins.plugins, list = [];
    for (const id of Object.keys(all)) {
      const p = all[id];
      list.push({ id, manifest: p.manifest, enabled: p.enabled, update: p.update, js: p.js });
    }
    const s = encodeURIComponent(JSON.stringify(list)), n = Math.ceil(s.length / 8000);
    for (let i = 0; i < n; i++) send({ i, n, d: s.slice(i * 8000, (i + 1) * 8000) });
  } catch (e) { send({ error: String(e) }); }
})()`;

function frame(text) {
  const b = Buffer.from(text);
  const h = b.length < 126 ? Buffer.from([0x81, b.length]) : Buffer.from([0x81, 126, b.length >> 8, b.length & 255]);
  return Buffer.concat([h, b]);
}

function save(list) {
  mkdirSync(out, { recursive: true });
  for (const p of list) {
    const dir = join(out, (p.manifest?.name ?? "unnamed").replace(/[^\w.-]+/g, "_") + "-" + createHash("sha1").update(p.id).digest("hex").slice(0, 6));
    mkdirSync(dir, { recursive: true });
    const { js, ...meta } = p;
    writeFileSync(join(dir, "index.js"), js ?? "");
    writeFileSync(join(dir, "info.json"), JSON.stringify(meta, null, 2));
    console.log(`saved ${p.manifest?.name} enabled=${p.enabled} ${js?.length ?? 0} chars, from ${p.id}`);
  }
}

const server = createServer((_, res) => res.writeHead(426).end());
server.on("upgrade", (req, sock) => {
  const key = createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`);
  console.log("Bunny connected");
  sock.write(frame(payload));
  let buf = Buffer.alloc(0), parts = [], chunks = [];
  sock.on("error", () => {});
  sock.on("data", d => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 2) {
      const fin = buf[0] & 0x80, op = buf[0] & 15;
      let len = buf[1] & 127, o = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); o = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); o = 10; }
      if (buf.length < o + 4 + len) return;
      const mask = buf.subarray(o, o + 4), data = Buffer.from(buf.subarray(o + 4, o + 4 + len));
      for (let i = 0; i < len; i++) data[i] ^= mask[i & 3];
      buf = buf.subarray(o + 4 + len);
      if (op === 8) return sock.end();
      if (op > 2) continue;
      parts.push(data);
      if (!fin) continue;
      const text = Buffer.concat(parts).toString(); parts = [];
      let msg; try { msg = JSON.parse(text).message; } catch { continue; }
      // Anything untagged is Discord's own logging: drop it.
      if (typeof msg !== "string" || !msg.startsWith(TAG)) continue;
      const m = JSON.parse(msg.slice(TAG.length));
      if (m.error) { console.log("phone error:", m.error); process.exit(1); }
      chunks[m.i] = m.d;
      if (Object.keys(chunks).length === m.n) {
        save(JSON.parse(decodeURIComponent(chunks.join(""))));
        sock.end(Buffer.from([0x88, 0]));
        process.exit(0);
      }
    }
  });
});
server.listen(9090, "127.0.0.1", () => console.log("waiting for Bunny on 127.0.0.1:9090"));
