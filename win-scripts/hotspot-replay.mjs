// Test only: N players through the simulated hotspot (hotspot.mjs) without emulators: the real room
// (gaemboy3ds-room.js, run by player 1's page) and connections (gaemboy3ds-repeat.js), with game traffic replayed from
// a recording (hotspot-proxy.mjs log with bytes, CAPTURE=true): player 1 replays the recording's host, the others its
// guests in turn. Writes a log in the same form, for hotspot-report.mjs.
//   usage: node hotspot-replay.mjs <recording.json> <players> <typical|busy> <seconds> <out.json> [seed]
import { readFileSync, writeFileSync } from 'node:fs';
import { Hotspot, PROFILES } from './hotspot.mjs';
const [recording, players, profile, seconds, out, seedArg] = process.argv.slice(2);
const N = Number(players), SECONDS = Number(seconds);
const web = new URL('../gaemboy-3ds-web/azahar-web/web/', import.meta.url);
let time = 0; Date.now = () => 1e12 + time; // the room counts with Date.now
const { Room, T, encode } = await import(new URL('gaemboy3ds-room.js', web));
const { RepeatLink } = await import(new URL('gaemboy3ds-repeat.js', web));
let seed = Number(seedArg) || 1; const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };

// Events in time order (binary heap).
const heap = []; let ids = 0; const cancelled = new Set();
const push = (e) => { heap.push(e); let i = heap.length - 1; while (i) { const j = (i - 1) >> 1; if (heap[j].at < e.at || (heap[j].at === e.at && heap[j].id < e.id)) break; heap[i] = heap[j]; i = j; } heap[i] = e; };
const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && (heap[c + 1].at < heap[c].at || (heap[c + 1].at === heap[c].at && heap[c + 1].id < heap[c].id))) c++; if (heap[c].at > last.at || (heap[c].at === last.at && heap[c].id > last.id)) break; heap[i] = heap[c]; i = c; } heap[i] = last; } return top; };
const later = (run, ms) => { const id = ++ids; push({ at: time + Math.max(0, ms), id, run }); return id; };
const cancel = (id) => cancelled.add(id);

const air = new Hotspot(PROFILES[profile], random);
const OVERHEAD = 28 + 60; // UDP/IP, DTLS and SCTP headers
const hex = (f, at) => { let s = ''; for (let i = 0; i < 6; i++) s += f[at + i].toString(16).padStart(2, '0'); return s; };
const hash = (f) => { let h = 2166136261; for (let i = 0; i < f.length; i++) h = Math.imul(h ^ f[i], 16777619); return h >>> 0; };
const log = [];
const station = (i) => `P${i + 1}`;
const emulatorGot = (i, f) => { if (f[0] === T.WIFI && f.length > 15) log.push([time, station(i), 'r', hex(f, 3), hex(f, 9), hash(f), f.length]); };

// One WebRTC connection: a RepeatLink at each end, messages through the hotspot.
function connection(a, b, onA, onB) {
  const ends = {};
  const channel = (from, to, deliverTo) => ({ bufferedAmount: 0, send(bytes) {
    const at = air.send(time, bytes.length + OVERHEAD, station(from), station(to));
    if (at !== null) later(() => ends[deliverTo].receive(bytes), at - time);
  } });
  ends.a = new RepeatLink(channel(a, b, 'b'), onA, { now: () => time, later, cancel: (id) => cancel(id) });
  ends.b = new RepeatLink(channel(b, a, 'a'), onB, { now: () => time, later, cancel: (id) => cancel(id) });
  return ends;
}

// Player 1 runs the room; its own seat has no network in between.
const room = new Room('SIM');
const macs = [];
const seats = [];
const hostSeat = room.connect({ send: (f) => emulatorGot(0, f), close() {} });
seats[0] = (f) => hostSeat.receive(f);
hostSeat.receive(encode(T.HELLO, { protocol: 1, name: 'P1' }));
macs[0] = [...room.members.values()][0].mac;
for (let i = 1; i < N; i++) {
  let seat;
  const ends = connection(0, i, (f) => seat.receive(f), (f) => {
    if (f[0] === T.WELCOME) macs[i] = JSON.parse(new TextDecoder().decode(f.subarray(1))).mac;
    else emulatorGot(i, f);
  });
  seat = room.connect({ send: (f) => ends.a.send(f), close() {} });
  seats[i] = (f) => ends.b.send(f);
  seats[i](encode(T.HELLO, { protocol: 1, name: station(i) }));
}

// The recording: what its host and each guest sent, by time.
const rows = JSON.parse(readFileSync(recording, 'utf8')).filter((r) => r[2] === 's' && r[7]);
const own = new Map();
for (const r of rows) { const c = own.get(r[1]) || own.set(r[1], new Map()).get(r[1]); c.set(r[3], (c.get(r[3]) || 0) + 1); }
const roleMac = new Map([...own].map(([st, c]) => [st, [...c].sort((x, y) => y[1] - x[1])[0][0]]));
const streams = new Map([...roleMac].map(([st, mac]) => [st, rows.filter((r) => r[1] === st && r[3] === mac)]));
const recordedHost = 'P1', recordedGuests = [...streams.keys()].filter((s) => s !== recordedHost).sort();
const t0 = Math.min(...rows.map((r) => r[0])), length = Math.max(...rows.map((r) => r[0])) - t0;
const START = 1000; // after joining
for (let i = 0; i < N; i++) {
  const stream = streams.get(i === 0 ? recordedHost : recordedGuests[(i - 1) % recordedGuests.length]);
  const offset = i === 0 ? 0 : random() * 16.7;
  for (let loopStart = 0; loopStart < SECONDS * 1000; loopStart += length + 16.7) {
    for (const r of stream) {
      const at = START + loopStart + (r[0] - t0) + offset;
      if (at > START + SECONDS * 1000) break;
      later(() => {
        const f = Uint8Array.from(atob(r[7]), (c) => c.charCodeAt(0));
        f.set(macs[i], 3); // as this player
        log.push([time, station(i), 's', hex(f, 3), hex(f, 9), hash(f), f.length]);
        seats[i](f);
      }, at);
    }
  }
}
const end = START + SECONDS * 1000 + 3000;
while (heap.length) { const e = pop(); if (e.at > end) break; if (cancelled.delete(e.id)) continue; time = e.at; e.run(); }
writeFileSync(out, JSON.stringify(log));
console.log(`${N} players, ${profile}: Wi-Fi crossings ${air.stats.crossings}, lost ${air.stats.lost} (${(100 * air.stats.lost / air.stats.crossings).toFixed(2)} %)`);
