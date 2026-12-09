// CPU-profiles the GAEMBOY emulator worker of the test Edge for <seconds> through the browser endpoint
// (Target.attachToTarget, flat session) and prints the top functions by self time.
//   node profile-worker.mjs <port> <seconds> [out.cpuprofile] [top=45]
import { writeFileSync } from 'node:fs';
const [port, secs = '5', out, top = '45'] = process.argv.slice(2);
const HARD_TIMEOUT = setTimeout(() => { console.error('timeout'); process.exit(4); }, (Number(secs) + 90) * 1000);
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find((t) => t.type === 'page' && t.url.includes('localhost'));
const worker = list.find((t) => t.type === 'worker' && page && t.parentId === page.id);
if (!worker) { console.error('emulator worker not found'); process.exit(2); }
const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
const ws = new WebSocket(webSocketDebuggerUrl);
await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
let id = 0;
const pending = new Map();
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}, sessionId) => new Promise((ok) => {
  const i = ++id; pending.set(i, ok); ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) }));
});
const att = await send('Target.attachToTarget', { targetId: worker.id, flatten: true });
const sid = att.result?.sessionId;
if (!sid) { console.error('attach failed', JSON.stringify(att)); process.exit(3); }
await send('Profiler.enable', {}, sid);
await send('Profiler.setSamplingInterval', { interval: 200 }, sid);
await send('Profiler.start', {}, sid);
await new Promise((r) => setTimeout(r, Number(secs) * 1000));
const res = await send('Profiler.stop', {}, sid);
const prof = res.result?.profile;
if (!prof) { console.error('no profile', JSON.stringify(res).slice(0, 300)); process.exit(5); }
if (out) writeFileSync(out, JSON.stringify(prof));
// Self time per node from samples.
const dt = new Map();
for (let i = 0; i < prof.samples.length; i++) dt.set(prof.samples[i], (dt.get(prof.samples[i]) || 0) + (prof.timeDeltas[i] || 0));
const byFn = new Map();
let total = 0;
for (const n of prof.nodes) {
  const t = dt.get(n.id) || 0;
  total += t;
  const key = n.callFrame.functionName || `(${n.callFrame.url.split('/').pop() || 'anon'})`;
  byFn.set(key, (byFn.get(key) || 0) + t);
}
const rows = [...byFn.entries()].sort((a, b) => b[1] - a[1]).slice(0, Number(top));
console.log(`total ${(total / 1000).toFixed(0)} ms sampled`);
for (const [k, t] of rows) console.log(`${(100 * t / total).toFixed(1).padStart(5)}%  ${(t / 1000).toFixed(0).padStart(6)} ms  ${k.slice(0, 110)}`);
await send('Target.detachFromTarget', { sessionId: sid });
ws.close();
process.exit(0);
