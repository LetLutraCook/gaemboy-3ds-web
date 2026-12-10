// CPU-profiles every thread of the test Edge through browser-wide tracing (works even when the
// emulator worker never yields to the debugger) and prints the top functions by self time for the
// busiest thread.   node trace-profile.mjs <port> <seconds> [top=40] [out.json]
import { writeFileSync } from 'node:fs';
const [port, secs = '5', top = '40', out] = process.argv.slice(2);
const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
const ws = new WebSocket(webSocketDebuggerUrl);
await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
let id = 0; const pending = new Map(); const events = []; let done;
const finished = new Promise((r) => { done = r; });
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  else if (m.method === 'Tracing.dataCollected') events.push(...m.params.value);
  else if (m.method === 'Tracing.tracingComplete') done();
};
const send = (method, params = {}) => new Promise((ok) => { const i = ++id; pending.set(i, ok); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Tracing.start', { traceConfig: { includedCategories: ['disabled-by-default-v8.cpu_profiler', 'v8'], recordMode: 'recordContinuously' }, transferMode: 'ReportEvents' });
await new Promise((r) => setTimeout(r, Number(secs) * 1000));
await send('Tracing.end');
await finished;
if (out) writeFileSync(out, JSON.stringify(events));
// Rebuild per-thread profiles from Profile / ProfileChunk events.
const profiles = new Map(); // id -> {tid, nodes: Map, samples: []}
for (const e of events) {
  if (e.name === 'Profile') profiles.set(e.id, { tid: e.tid, nodes: new Map(), samples: [] });
  if (e.name !== 'ProfileChunk') continue;
  const p = profiles.get(e.id) || (profiles.set(e.id, { tid: e.tid, nodes: new Map(), samples: [] }), profiles.get(e.id));
  const d = e.args?.data || {};
  for (const n of d.cpuProfile?.nodes || []) p.nodes.set(n.id, n);
  for (const s of d.cpuProfile?.samples || []) p.samples.push(s);
}
const rows = [];
for (const [pid, p] of profiles) {
  const self = new Map();
  let busy = 0;
  for (const s of p.samples) {
    const n = p.nodes.get(s); const name = n?.callFrame?.functionName || '(anon)';
    if (name === '(idle)' || name === '(program)') continue;
    busy++; self.set(name, (self.get(name) || 0) + 1);
  }
  rows.push({ pid, tid: p.tid, total: p.samples.length, busy, self });
}
rows.sort((a, b) => b.busy - a.busy);
for (const r of rows.slice(0, 3)) {
  console.log(`== thread ${r.tid}: ${r.busy} busy of ${r.total} samples`);
  const list = [...r.self.entries()].sort((a, b) => b[1] - a[1]).slice(0, Number(top));
  for (const [name, n] of list) console.log(`${(100 * n / r.busy).toFixed(1).padStart(5)}%  ${name}`);
  // CALLERS=<name>: the most common 4-deep caller chains of that function
  if (process.env.CALLERS) {
    const p = profiles.get(r.pid); const chains = new Map();
    for (const s of p.samples) {
      let n = p.nodes.get(s);
      if (!n || n.callFrame?.functionName !== process.env.CALLERS) continue;
      const names = [];
      for (let i = 0; i < 4 && n?.parent; i++) { n = p.nodes.get(n.parent); names.push(n?.callFrame?.functionName || '?'); }
      const k = names.map((x) => x.slice(0, 60)).join(' < '); chains.set(k, (chains.get(k) || 0) + 1);
    }
    console.log(`-- callers of ${process.env.CALLERS}`);
    for (const [k, n] of [...chains].sort((a, b) => b[1] - a[1]).slice(0, 6)) console.log(`${n}  ${k}`);
  }
}
process.exit(0);
