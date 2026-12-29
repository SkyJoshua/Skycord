// Runs JS inside a --dev build of Skycord. Usage: node tools/eval.mjs file.js   (or - for stdin)
// The script's return value is printed. Discord's own log lines are dropped.
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const code = readFileSync(process.argv[2] === "-" ? 0 : process.argv[2], "utf8"), TAG = "@@SKYEVAL@@";
const payload = `(async()=>{let o;try{o={ok:await(async()=>{${code}\n})()}}catch(e){o={err:String(e&&e.stack||e)}}
let s;try{s=JSON.stringify(o)}catch(e){s=JSON.stringify({err:"unserialisable: "+e})}
s=encodeURIComponent(s);const n=Math.ceil(s.length/8000);for(let i=0;i<n;i++)globalThis.__skyDebugSend("${TAG}"+JSON.stringify({i,n,d:s.slice(i*8000,(i+1)*8000)}))})()`;
const frame = t => { const b = Buffer.from(t); let h; if (b.length < 126) h = Buffer.from([0x81, b.length]); else if (b.length < 65536) { h = Buffer.alloc(4); h[0] = 0x81; h[1] = 126; h.writeUInt16BE(b.length, 2); } else { h = Buffer.alloc(10); h[0] = 0x81; h[1] = 127; h.writeBigUInt64BE(BigInt(b.length), 2); } return Buffer.concat([h, b]); };
const server = createServer((_, r) => r.writeHead(426).end());
server.on("upgrade", (req, sock) => {
  const key = createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`);
  sock.write(frame(payload)); sock.on("error", () => {});
  let buf = Buffer.alloc(0), parts = [], chunks = [];
  sock.on("data", d => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 2) {
      const fin = buf[0] & 128, op = buf[0] & 15; let len = buf[1] & 127, o = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); o = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); o = 10; }
      if (buf.length < o + 4 + len) return;
      const mask = buf.subarray(o, o + 4), data = Buffer.from(buf.subarray(o + 4, o + 4 + len));
      for (let i = 0; i < len; i++) data[i] ^= mask[i & 3];
      buf = buf.subarray(o + 4 + len);
      if (op === 8) return sock.end(); if (op > 2) continue;
      parts.push(data); if (!fin) continue;
      const msg = Buffer.concat(parts).toString(); parts = [];
      if (!msg.startsWith(TAG)) continue;
      const m = JSON.parse(msg.slice(TAG.length)); chunks[m.i] = m.d;
      if (Object.keys(chunks).length !== m.n) continue;
      const r = JSON.parse(decodeURIComponent(chunks.join("")));
      console.log(r.err ? "ERROR " + r.err : typeof r.ok === "string" ? r.ok : JSON.stringify(r.ok, null, 1));
      sock.end(Buffer.from([0x88, 0])); process.exit(r.err ? 1 : 0);
    }
  });
});
server.listen(9090, "127.0.0.1");
setTimeout(() => { console.log("no answer from the app within 10s"); process.exit(2); }, 10000);
