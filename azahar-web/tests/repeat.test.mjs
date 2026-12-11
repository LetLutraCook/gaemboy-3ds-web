import assert from 'node:assert/strict';
import test from 'node:test';
import { RepeatLink, pack, unpack } from '../web/gaemboy3ds-repeat.js';

// Two links in simulated time; rng with a fixed seed.
function network({ delay = 20, jitter = 10, loss = 0, burst = 1, cut = () => false, bytesPerMs = 0 }) {
  let time = 0;
  let seed = 7;
  const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const events = [];
  let id = 0;
  const later = (run, ms) => { events.push({ at: time + ms, id: ++id, run }); return id; };
  const cancel = (which) => { const i = events.findIndex((e) => e.id === which); if (i >= 0) events.splice(i, 1); };
  const ends = [];
  const sent = { bytes: 0 };
  const make = (me) => {
    let dropping = 0;
    const got = [];
    let free = 0; // a link this slow queues messages, as a browser does after losses
    const channel = { bufferedAmount: 0, send(bytes) {
      sent.bytes += bytes.length;
      if (bytesPerMs) {
        free = Math.max(free, time) + bytes.length / bytesPerMs;
        channel.bufferedAmount += bytes.length;
        const wait = free - time;
        later(() => { channel.bufferedAmount -= bytes.length; }, wait);
        later(() => pass(bytes), wait);
        return;
      }
      pass(bytes);
    } };
    const pass = (bytes) => {
      assert.ok(bytes.length <= 1100 || bytes.length < 1600, 'message size');
      if (cut(time)) return;
      if (dropping > 0) { dropping--; return; }
      if (random() < loss / burst) { dropping = burst - 1; return; }
      later(() => ends[1 - me].link.receive(bytes), delay + random() * jitter);
    };
    return { got, link: new RepeatLink(channel, (frame) => got.push([frame, time]), { now: () => time, later, cancel }) };
  };
  ends.push(make(0), make(1));
  return { ends, sent, later, run(until) {
    for (;;) {
      events.sort((a, b) => a.at - b.at || a.id - b.id);
      if (!events.length || events[0].at > until) break;
      const event = events.shift();
      time = event.at;
      event.run();
    }
    time = until;
  } };
}
function gameFrame(n, size = 691) {
  const frame = new Uint8Array(size);
  for (let i = 0; i < size; i += 5) frame[i] = i * 7;
  for (let i = 80; i < 118; i++) frame[i] = n * (i + 3);
  new DataView(frame.buffer).setUint32(40, n);
  return frame;
}
function play(net, frames, make = gameFrame) {
  const at = [];
  for (let n = 0; n < frames; n++) net.later(() => { at[n] = n * 16.7; for (const { link } of net.ends) link.send(make(n)); }, n * 16.7);
  net.run(frames * 16.7 + 5000);
  let worst = 0;
  for (const { got, link } of net.ends) {
    assert.equal(got.length, frames);
    got.forEach(([frame, time], n) => { assert.deepEqual(frame, make(n)); worst = Math.max(worst, time - at[n]); });
    assert.equal(link.waiting.size, 0);
  }
  return worst;
}

test('packing gives the same bytes back', () => {
  const random = (n) => Uint8Array.from({ length: n }, () => Math.random() * 256);
  const base = gameFrame(1);
  for (const [frame, from] of [[gameFrame(2), base], [gameFrame(2, 300), base], [gameFrame(2, 1400), base],
    [gameFrame(3), new Uint8Array(0)], [base, base], [new Uint8Array(0), base], [new Uint8Array(5000), random(20)]]) {
    const packed = pack(frame, from);
    if (packed) assert.deepEqual(unpack(packed, frame.length, from), frame);
  }
  assert.ok(pack(gameFrame(2), base).length < 80);
  assert.equal(pack(random(500), random(500)), null);
});

test('everything arrives once, in order, and soon, despite losses', () => {
  assert.ok(play(network({}), 600) <= 30);
  assert.ok(play(network({ loss: 0.02 }), 3000) < 75);
  assert.ok(play(network({ loss: 0.05, burst: 3 }), 3000) < 150);
  play(network({ loss: 0.3 }), 1000);
});

test('frames of any size, also ones that do not compress', () => {
  let seed = 3;
  const noise = Array.from({ length: 500 }, (_, n) => Uint8Array.from({ length: 1 + (n * 37) % 1500 }, () => (seed = (seed * 48271) % 2147483647) & 255));
  play(network({ loss: 0.05 }), 500, (n) => noise[n]);
});

test('a slow, lossy connection carries many frames per message instead of falling behind', () => {
  const net = network({ loss: 0.03, bytesPerMs: 6 }); // 6 KB/s: one message per 16.7 ms would not fit
  // A falling-behind link would reach tens of seconds. Here a message takes 183 ms to leave, so repairing a lost one,
  // after the confirmation came back through the same kind of queue, takes up to about a second.
  assert.ok(play(net, 1200) < 2000);
});

test('continues after the connection was away for two seconds', () => {
  play(network({ cut: (time) => time > 1000 && time < 3000 }), 600);
});

test('damaged messages do no harm', () => {
  const got = [];
  const link = new RepeatLink({ bufferedAmount: 0, send() {} }, (f) => got.push(f), { later: () => 0, cancel() {} });
  link.send(new Uint8Array(10));
  for (let i = 0; i < 20000; i++) link.receive(Uint8Array.from({ length: Math.random() * 60 }, () => (Math.random() < 0.5 ? 0 : Math.random() * 256)));
  for (const frame of got) assert.ok(frame.length < 0x8000);
});
