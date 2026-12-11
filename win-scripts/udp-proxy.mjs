// Test only: the network between two browsers. Two UDP ports; what arrives on one leaves from the other,
// later or not at all. GET http://127.0.0.1:8799/set?delay=40&jitter=10&loss=2&burst=1 (ms one way, %, packets lost in a row)
import dgram from 'node:dgram'; import http from 'node:http'; import os from 'node:os';
const ip = Object.values(os.networkInterfaces()).flat().find(a => a.family==='IPv4' && !a.internal && a.address.startsWith('192.168.'))?.address
  ?? Object.values(os.networkInterfaces()).flat().find(a => a.family==='IPv4' && !a.internal).address;
let c = { delay:0, jitter:0, loss:0, burst:1 }; let st = { passed:0, lost:0, bytes:0 };
const q = []; 
const pump = () => { const n = performance.now(); while (q.length && q[0].at <= n) { const m = q.shift(); m.from.send(m.b, m.to.port, m.to.address); } setImmediate(pump); };
const mk = async () => { const s = dgram.createSocket('udp4'); await new Promise(r => s.bind(0, ip, r)); s.setRecvBufferSize(1<<20); s.last = 0; s.drop = 0; return s; };
const a = await mk(), b = await mk();
const wire = (s, other) => s.on('message', (m, r) => { if (r.address !== ip) return; s.peer = r; if (!other.peer) return;
  if (s.drop > 0) { s.drop--; st.lost++; return; }
  if (m[0] >= 20 && Math.random()*100 < c.loss / c.burst) { s.drop = c.burst-1; st.lost++; return; }
  st.passed++; st.bytes += m.length;
  const at = Math.max(s.last, performance.now() + c.delay + Math.random()*c.jitter); s.last = at;
  let i = q.length; while (i && q[i-1].at > at) i--; q.splice(i, 0, { at, b:m, from:other, to:other.peer }); });
wire(a,b); wire(b,a); pump();
http.createServer((req, res) => { const u = new URL(req.url, 'http://x'); res.setHeader('Access-Control-Allow-Origin','*'); res.setHeader('Cross-Origin-Resource-Policy','cross-origin');
  if (u.pathname === '/set') { for (const [k,v] of u.searchParams) c[k] = +v; st = { passed:0, lost:0, bytes:0 }; }
  if (u.pathname === '/reset') { a.peer = b.peer = undefined; }
  res.end(JSON.stringify({ ip, a:a.address().port, b:b.address().port, c, st })); }).listen(8799, '127.0.0.1');
