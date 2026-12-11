// Reads a log from hotspot-proxy.mjs (/dump) and prints, per sender -> receiver: game frames, how many never arrived,
// delay from one emulator to the other (median, 99th percentile, max) and the longest time without a frame.
//   usage: node hotspot-report.mjs <log.json> [seconds to skip at both ends=2]
import { readFileSync } from 'node:fs';
const rows = JSON.parse(readFileSync(process.argv[2], 'utf8')); const skip = (Number(process.argv[3]) || 2) * 1000;
const own = new Map(); // station -> its console's address
const counts = new Map();
for (const [, st, k, from] of rows) if (k === 's') { const c = counts.get(st) || new Map(); c.set(from, (c.get(from) || 0) + 1); counts.set(st, c); }
for (const [st, c] of counts) own.set(st, [...c].sort((a, b) => b[1] - a[1])[0][0]);
const stationOf = new Map([...own].map(([s, m]) => [m, s]));
const t0 = Math.min(...rows.map((r) => r[0])) + skip, t1 = Math.max(...rows.map((r) => r[0])) - skip;
const received = new Map(); // receiver|hash -> times
for (const [t, st, k, from, to, h] of rows) if (k === 'r' && (to === 'ffffffffffff' || to === own.get(st))) {
  const key = `${st}|${h}`; (received.get(key) || received.set(key, []).get(key)).push(t);
}
const links = new Map();
for (const [t, st, k, from, to, h] of rows) {
  if (k !== 's' || t < t0 || t > t1 || from !== own.get(st)) continue;
  const targets = to === 'ffffffffffff' ? [...own.keys()].filter((s) => s !== st) : [stationOf.get(to)].filter(Boolean);
  for (const rx of targets) {
    const L = links.get(`${st} > ${rx}`) || links.set(`${st} > ${rx}`, { sent: 0, missing: 0, delays: [], times: [], pairs: [] }).get(`${st} > ${rx}`);
    L.sent++;
    const list = received.get(`${rx}|${h}`) || []; const i = list.findIndex((x) => x >= t - 1);
    if (i < 0) { L.missing++; continue; }
    const at = list.splice(i, 1)[0]; L.delays.push(at - t); L.times.push(at); L.pairs.push([t, at]);
  }
}
const q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
let worst = { p99: 0, max: 0, gap: 0, added: 0, missing: 0, sent: 0 };
for (const [name, L] of [...links].sort()) {
  L.delays.sort((a, b) => a - b); L.times.sort((a, b) => a - b);
  let gap = 0; for (let i = 1; i < L.times.length; i++) gap = Math.max(gap, L.times[i] - L.times[i - 1]);
  // Longest wait the network added: time between two frames arriving, minus the time between them being sent.
  L.pairs.sort((a, b) => a[0] - b[0]);
  let added = 0; for (let i = 1; i < L.pairs.length; i++) added = Math.max(added, (L.pairs[i][1] - L.pairs[i - 1][1]) - (L.pairs[i][0] - L.pairs[i - 1][0]));
  const r = { p50: q(L.delays, .5), p99: q(L.delays, .99), max: L.delays.at(-1), gap, added };
  console.log(`${name.padEnd(12)} frames ${String(L.sent).padStart(5)}  never arrived ${L.missing}  delay p50 ${r.p50.toFixed(1)} p99 ${r.p99.toFixed(1)} max ${r.max.toFixed(1)} ms  longest without a frame ${gap.toFixed(0)} ms, added by the network ${added.toFixed(0)} ms`);
  worst = { p99: Math.max(worst.p99, r.p99), max: Math.max(worst.max, r.max), gap: Math.max(worst.gap, gap), added: Math.max(worst.added, added), missing: worst.missing + L.missing, sent: worst.sent + L.sent };
}
console.log(`WORST p99 ${worst.p99.toFixed(1)} max ${worst.max.toFixed(1)} gap ${worst.gap.toFixed(0)} added ${worst.added.toFixed(0)} never-arrived ${worst.missing}/${worst.sent} over ${((t1 - t0) / 1000).toFixed(0)} s`);
