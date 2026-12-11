// Test only: every WebRTC connection between the test browsers goes through a simulated phone hotspot (hotspot.mjs).
// Pages ask GET /pair?me=<own ICE ufrag>&other=<other's ufrag>&station=<browser> for the port to send to. Pages also POST
// /log with what their emulators sent and received; GET /dump?file=<path> writes it out. GET /set?profile=typical|busy.
//   usage: node hotspot-proxy.mjs [profile]
import dgram from 'node:dgram'; import http from 'node:http'; import os from 'node:os'; import { writeFileSync } from 'node:fs';
import { Hotspot, PROFILES } from './hotspot.mjs';
const ip = Object.values(os.networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal && a.address.startsWith('192.168.'))?.address;
let profile = process.argv[2] || 'typical'; let air = new Hotspot(PROFILES[profile]);
const pairs = new Map(); let log = [];
const queue = []; let timer = null;
function pump() {
  timer = null; const n = performance.now();
  while (queue.length && queue[0].at <= n + 0.2) { const m = queue.shift(); try { m.from.send(m.b, m.to.port, m.to.address); } catch { /* closed by /reset */ } }
  if (!queue.length) return;
  const wait = queue[0].at - performance.now();
  timer = wait > 2 ? setTimeout(pump, wait - 1.5) : setImmediate(pump);
}
async function socket() { const s = dgram.createSocket('udp4'); await new Promise((r) => s.bind(0, ip, r)); s.setRecvBufferSize(1 << 21); return s; }
async function pair(key) {
  let p = pairs.get(key); if (p) return p;
  p = { sides: {} }; pairs.set(key, p);
  for (const side of ['x', 'y']) p.sides[side] = { s: await socket(), peer: null, station: side };
  const wire = (me, other) => me.s.on('message', (b, r) => {
    if (r.address !== ip) return; me.peer = r; if (!other.peer) return;
    if (b[0] < 20) { other.s.send(b, other.peer.port, other.peer.address); return; } // STUN: straight through
    const at = air.send(performance.now(), b.length + 28, me.station, other.station);
    if (at === null) return;
    let i = queue.length; while (i && queue[i - 1].at > at) i--; queue.splice(i, 0, { at, b, from: other.s, to: other.peer });
    if (!timer) timer = setImmediate(pump);
  });
  wire(p.sides.x, p.sides.y); wire(p.sides.y, p.sides.x);
  return p;
}
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'); const q = Object.fromEntries(u.searchParams);
  res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  if (req.method === 'OPTIONS') { res.setHeader('Access-Control-Allow-Headers', '*'); res.end(); return; }
  if (u.pathname === '/log') { let body = ''; for await (const c of req) body += c; try { log.push(...JSON.parse(body)); } catch {} res.end('ok'); return; }
  if (u.pathname === '/pair') {
    const [a, b] = [q.me, q.other].sort(); const p = await pair(`${a}|${b}`); const side = q.me === a ? 'x' : 'y';
    p.sides[side].station = q.station;
    res.end(JSON.stringify({ ip, port: p.sides[side].s.address().port })); return;
  }
  if (u.pathname === '/set') { if (q.profile) profile = q.profile; air = new Hotspot(PROFILES[profile]); log = []; }
  if (u.pathname === '/clear') log = [];
  if (u.pathname === '/reset') { queue.length = 0; for (const p of pairs.values()) for (const s of Object.values(p.sides)) s.s.close(); pairs.clear(); log = []; }
  if (u.pathname === '/dump') { writeFileSync(q.file, JSON.stringify(log)); }
  res.end(JSON.stringify({ ip, profile, pairs: pairs.size, logged: log.length, air: air.stats }));
}).listen(8799, '127.0.0.1', () => console.log('hotspot proxy on 8799,', profile, ip));
