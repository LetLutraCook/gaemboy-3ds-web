// node --test server/   (the room logic through a real server, with the pages' own room file)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';
import { PROTOCOL, T, decode, encode, isPrivateAddress, networkOf } from '../azahar-web/web/gaemboy3ds-room.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let child;
let base;
before(async () => {
  const site = mkdtempSync(path.join(tmpdir(), 'gb3ds-'));
  cpSync(path.join(HERE, '../azahar-web/web'), site, { recursive: true });
  writeFileSync(path.join(site, '.secret'), 'no');
  child = spawn(process.execPath, [path.join(HERE, 'server.mjs'), site], { env: { ...process.env, PORT: '0' } });
  child.stderr.pipe(process.stderr);
  base = await new Promise((ok) => child.stdout.on('data', (d) => ok(/http:\/\/[^/]+/.exec(d)[0])));
});
after(() => child.kill());

async function player({ room = '', origin = base, protocol = PROTOCOL, name = 'P' } = {}) {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/multiplayer?room=${room}`, { origin });
  const queue = [];
  const waiting = [];
  ws.on('message', (data) => {
    const frame = new Uint8Array(data);
    const index = waiting.findIndex((w) => w.type === frame[0]);
    if (index >= 0) waiting.splice(index, 1)[0].ok(frame); else queue.push(frame);
  });
  await new Promise((ok, fail) => { ws.on('open', ok); ws.on('error', fail); });
  const next = (type) => {
    const index = queue.findIndex((frame) => frame[0] === type);
    if (index >= 0) return Promise.resolve(queue.splice(index, 1)[0]);
    return new Promise((ok, fail) => {
      waiting.push({ type, ok });
      setTimeout(() => fail(new Error(`no frame of type ${type}`)), 3000).unref();
    });
  };
  ws.send(encode(T.HELLO, { protocol, name }));
  return { ws, next, queue };
}
const wifi = (from, to, byte) => new Uint8Array([T.WIFI, 1, 11, ...from, ...to, byte]);
const ALL = [255, 255, 255, 255, 255, 255];

test('frames go to everyone or to one member, only under the sender\'s own address', async () => {
  const a = await player();
  const { code, mac: macA } = decode(await a.next(T.WELCOME));
  const b = await player({ room: code.toLowerCase() });
  const { mac: macB } = decode(await b.next(T.WELCOME));
  const c = await player({ room: code });
  const { mac: macC } = decode(await c.next(T.WELCOME));
  assert.equal(new Set([macA, macB, macC].map(String)).size, 3);

  a.ws.send(wifi(macA, ALL, 1));
  assert.equal((await b.next(T.WIFI)).at(-1), 1);
  assert.equal((await c.next(T.WIFI)).at(-1), 1);
  b.ws.send(wifi(macA, ALL, 2)); // pretends to be a
  b.ws.send(wifi(macB, macC, 3));
  assert.equal((await c.next(T.WIFI)).at(-1), 3);
  b.ws.send(wifi(macB, macA, 4));
  assert.equal((await a.next(T.WIFI)).at(-1), 4);
  assert.equal(c.queue.filter((f) => f[0] === T.WIFI).length, 0);

  b.ws.close(); // the others' consoles hear a goodbye from it
  const bye = await a.next(T.WIFI);
  assert.equal(bye[1], 4);
  assert.deepEqual([...bye.subarray(3, 9)], macB);
  a.ws.close(); c.ws.close();
});

test('refusals: unknown room, wrong version, other sites, large frames', async () => {
  assert.equal(decode(await (await player({ room: 'ZZZZZZ' })).next(T.ERROR)).reason, 'not-found');
  assert.equal(decode(await (await player({ protocol: 99 })).next(T.ERROR)).reason, 'version');
  await assert.rejects(player({ origin: 'https://elsewhere.example' }));
  const big = await player();
  await big.next(T.WELCOME);
  const closed = new Promise((ok) => big.ws.on('close', ok));
  big.ws.send(new Uint8Array(100000));
  await closed;
});

test('a room disappears with its last member', async () => {
  const a = await player();
  const { code } = decode(await a.next(T.WELCOME));
  a.ws.close();
  await new Promise((ok) => setTimeout(ok, 200));
  assert.equal(decode(await (await player({ room: code })).next(T.ERROR)).reason, 'not-found');
  assert.match(await (await fetch(`${base}/health`)).text(), /^ok 0 rooms/);
});

test('files: isolation headers, server mode, nothing outside the site', async () => {
  const page = await fetch(`${base}/`);
  assert.equal(page.headers.get('cross-origin-opener-policy'), 'same-origin');
  assert.equal(page.headers.get('cross-origin-embedder-policy'), 'require-corp');
  assert.equal((await (await fetch(`${base}/multiplayer.json`)).json()).mode, 'server');
  for (const name of ['/.secret', '/..%2fserver.mjs', '/%2e%2e/%2e%2e/x', '/..%5cx', '/missing']) {
    assert.equal((await fetch(base + name)).status, 404, name);
  }
  const etag = page.headers.get('etag');
  assert.equal((await fetch(`${base}/`, { headers: { 'If-None-Match': etag } })).status, 304);
});

test('players wait for one whose emulator is stuck, but only those playing with it', async () => {
  const a = await player();
  const { code, mac: macA } = decode(await a.next(T.WELCOME));
  const b = await player({ room: code });
  const { mac: macB } = decode(await b.next(T.WELCOME));
  const c = await player({ room: code });
  await c.next(T.WELCOME);
  const stall = (p, on) => p.ws.send(new Uint8Array([T.STALL, on]));
  a.ws.send(wifi(macA, macB, 1));
  await b.next(T.WIFI);
  stall(a, 1);
  assert.equal((await b.next(T.HOLD))[1], 1);
  stall(b, 1); // both stuck: a is held too, and each is freed when the other recovers
  assert.equal((await a.next(T.HOLD))[1], 1);
  stall(a, 0);
  assert.equal((await b.next(T.HOLD))[1], 0);
  b.ws.close(); // gone while stuck
  assert.equal((await a.next(T.HOLD))[1], 0);
  assert.equal(c.queue.filter((f) => f[0] === T.HOLD).length, 0);
  a.ws.close(); c.ws.close();
});

async function neighbour(name, headers = {}) {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/nearby`, { origin: base, headers });
  const got = [];
  ws.on('message', (data) => got.push(JSON.parse(data)));
  await new Promise((ok, fail) => { ws.on('open', ok); ws.on('error', fail); });
  const say = (message) => ws.send(JSON.stringify(message));
  say({ t: 'me', name, game: 'Game', players: 0 });
  const until = async (test) => {
    for (let i = 0; i < 100; i++) {
      const found = got.findLast(test);
      if (found) return found;
      await new Promise((ok) => setTimeout(ok, 20));
    }
    throw new Error(`${name}: not received, got ${JSON.stringify(got)}`);
  };
  return { ws, got, say, until };
}

test('nearby: players see each other; only who asked gets the code', async () => {
  const a = await neighbour('Ann');
  const b = await neighbour('Bob');
  const c = await neighbour('Cid');
  const list = await a.until((m) => m.t === 'list' && m.players.length === 2);
  const bob = list.players.find((p) => p.name === 'Bob').id;
  assert.equal(list.players.find((p) => p.name === 'Bob').game, 'Game');
  b.say({ t: 'answer', to: list.you, ok: true, code: 'EARLY2' }); // nobody asked
  a.say({ t: 'ask', to: bob });
  assert.equal((await b.until((m) => m.t === 'ask')).from, list.you);
  c.say({ t: 'answer', to: list.you, ok: true, code: 'WRONG2' }); // not the one who was asked
  b.say({ t: 'answer', to: list.you, ok: true, code: 'ABC234' });
  assert.deepEqual(await a.until((m) => m.t === 'answer'), { t: 'answer', from: bob, ok: true, code: 'ABC234' });
  assert.equal(a.got.filter((m) => m.t === 'answer').length, 1);
  assert.equal(c.got.filter((m) => m.t !== 'list').length, 0);
  b.ws.close();
  await a.until((m) => m.t === 'list' && m.players.length === 1 && m.players[0].name === 'Cid');
  a.ws.close(); c.ws.close();
});

test('nearby: refused behind a proxy whose addresses are not trusted', async () => {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/nearby`, { origin: base, headers: { 'X-Forwarded-For': '203.0.113.5' } });
  await new Promise((ok) => ws.on('close', ok));
});

test('networks: same router, same network', () => {
  assert.equal(networkOf('203.0.113.5'), '203.0.113.5');
  assert.equal(networkOf('::ffff:203.0.113.5'), '203.0.113.5');
  assert.equal(networkOf('2001:db8:1:2:aaaa::1'), networkOf('2001:0db8:1:2:bbbb:cccc:dddd:1'));
  assert.notEqual(networkOf('2001:db8:1:2::1'), networkOf('2001:db8:1:3::1'));
  assert.equal(networkOf('abc.local'), null);
  assert.ok(isPrivateAddress('192.168.1.4') && isPrivateAddress('::ffff:10.0.0.1') && isPrivateAddress('fe80::1'));
  assert.ok(!isPrivateAddress('172.32.0.1') && !isPrivateAddress('2001:db8::1'));
});
