import assert from 'node:assert/strict';
import test from 'node:test';
import { lockstep, stepNeeded } from '../web/gaemboy3ds-lockstep.js';

// The parts of an NSMB2 packet the reader looks at; the host's and guest's headers differ in size.
function packet(host, oldest, slot) {
  const f = new Uint8Array(host ? 691 : 687);
  f.set([2, 1]);
  f.set(host ? [4, 0x0c] : [5, 0x08], 58);
  const at = host ? 84 : 80;
  f.set([6, 6, 0x10, slot], at - 3);
  new DataView(f.buffer).setUint32(at + 1, oldest, true);
  for (let i = 0; i < 6; i++) f.set([(slot + i) % 8, 1], at + 5 + 2 * i);
  return f;
}

test('reads the newest step from host and guest packets', () => {
  assert.equal(lockstep(packet(true, 0x0b34, 3)), 0x0b39);
  assert.equal(lockstep(packet(false, 0x0b35, 7)), 0x0b3a);
  assert.equal(stepNeeded(packet(true, 0x0b34, 3)), 0x0b37);
});

test('ignores everything else', () => {
  const beacon = packet(true, 100, 0); beacon[1] = 0;
  const other = packet(true, 100, 0); other[91] = 7;
  for (const f of [beacon, other, new Uint8Array(20), new Uint8Array(691)]) assert.equal(stepNeeded(f), 0);
});
