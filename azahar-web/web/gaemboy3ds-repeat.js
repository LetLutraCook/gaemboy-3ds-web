// An ordered stream of frames over a channel that may lose, repeat or reorder messages (a WebRTC data
// channel without retransmissions). WebRTC's own reliable channel notices a lost packet only after
// 100 to 400 ms and holds back everything behind it, which is a visible freeze in a game. Here every
// message also repeats the latest frames the other side has not confirmed, so the next message, one
// emulated frame later, makes up for a lost one. Consecutive frames of a game differ in a few bytes, so
// each is stored as its difference from one the other side has confirmed. Small messages matter: after
// losses the browser limits what may be under way to about 5 KB and makes the rest wait.
//
// Message: u32 next frame expected from the other side, u32 bit i = frame expected + 1 + i is here too,
// then frames, newest first: u32 number, u16 length, and either the bytes, or, with the top bit of the
// length set, u16 packed size, u8 distance to the frame it is the difference from (0: from zeros) and
// the packed difference.
const MESSAGE_SIZE = 1100; // fits one network packet
const PACKED = 0x8000;
const REPEATS = 6; // times a frame travels along with newer ones; after that only the timer resends it
const EARLY_MS = 8; // a second copy after this long, a third after twice that: games that wait for each other send
// nothing new while a frame is missing, so there would be no next message to bring it
const ACK_MS = 8; // confirm after this long if nothing else is being sent
const WINDOW = 1024; // frames ahead of the expected one that are kept
const MAX_BUFFERED = 3000; // a connection this far behind gets nothing new until it catches up
const HISTORY = 255; // frames kept as a base for differences
const RESEND_AT_ONCE = 16;

// Difference from base (zeros past its end) as runs: bytes to skip, bytes that follow, those bytes.
// Null if that is not smaller.
export function pack(frame, base) {
  const out = new Uint8Array(frame.length);
  let n = 0;
  const number = (v) => { if (v > 127) out[n++] = (v & 127) | 128; out[n++] = v > 127 ? v >> 7 : v; };
  const diff = (i) => frame[i] ^ (i < base.length ? base[i] : 0);
  for (let i = 0; i < frame.length;) {
    let from = i;
    while (from < frame.length && !diff(from)) from++;
    if (from === frame.length) break;
    let to = from + 1; // past the last different byte; gaps of 1 or 2 equal bytes are not worth a run
    for (let j = to; j < frame.length && j < to + 3; j++) if (diff(j)) to = j + 1;
    if (n + 4 + to - from > out.length) return null;
    number(from - i);
    number(to - from);
    for (let j = from; j < to; j++) out[n++] = diff(j);
    i = to;
  }
  return out.subarray(0, n);
}

// Null if the data makes no sense.
export function unpack(packed, length, base) {
  const frame = new Uint8Array(length);
  frame.set(base.subarray(0, length));
  let p = 0;
  let at = 0;
  const number = () => { const low = packed[p++]; return low > 127 ? (low & 127) | (packed[p++] << 7) : low; };
  while (p < packed.length) {
    at += number();
    const count = number();
    if (!count || !(at + count <= length) || p + count > packed.length) return null;
    for (let i = 0; i < count; i++) frame[at++] ^= packed[p++];
  }
  return frame;
}

const NOTHING = new Uint8Array(0);
// Frames likely to be similar: same size, same sender.
const kind = (frame) => frame.length * 256 + (frame[8] || 0);

export class RepeatLink {
  // channel: { send(bytes), bufferedAmount }. deliver(frame) gets the other side's frames in order.
  constructor(channel, deliver, { now = () => performance.now(), later = setTimeout, cancel = clearTimeout } = {}) {
    Object.assign(this, { channel, deliver, now, later, cancel });
    this.number = 0; // of the next frame to send
    this.waiting = new Map(); // number -> { frame, first, last, times }: not confirmed, oldest first
    this.expected = 0;
    this.early = new Map(); // frames after a missing one
    this.bases = new Map(); // kind -> { number, frame }: the latest confirmed one
    this.history = new Map(); // the latest frames delivered
    this.rtt = 60;
    this.spread = 20;
    this.ackAt = 0; // when a confirmation is due, 0 = none
    this.timer = null;
    this.timerAt = 0;
    this.stats = { repeated: 0, resent: 0, recovered: 0, late: 0 };
  }

  send(frame) {
    const time = this.now();
    this.waiting.set(this.number, { frame, first: time, last: -Infinity, times: 0 });
    this.#message(this.number++, true);
    this.#schedule();
  }

  // One message: the given frame, if withOlder also older unconfirmed ones as far as they fit.
  #message(newest, withOlder = false) {
    if (this.channel.bufferedAmount > MAX_BUFFERED) return false;
    const time = this.now();
    const parts = [];
    let size = 8;
    const add = (number, entry) => {
      const { frame } = entry;
      const base = this.bases.get(kind(frame));
      const back = base && number > base.number && number - base.number <= HISTORY ? number - base.number : 0;
      const packed = pack(frame, back ? base.frame : NOTHING);
      const cost = packed ? 9 + packed.length : 6 + frame.length;
      if (parts.length && size + cost > MESSAGE_SIZE) return false;
      parts.push([number, frame, packed, back]);
      size += cost;
      entry.last = time;
      entry.times++;
      return true;
    };
    const entry = this.waiting.get(newest);
    if (entry) {
      add(newest, entry);
      for (let number = newest - 1, misses = 0; withOlder && number >= newest - 64 && number >= 0 && misses < 2; number--) {
        const older = this.waiting.get(number);
        if (!older || older.times > REPEATS) continue;
        if (add(number, older)) this.stats.repeated++; else misses++;
      }
    }
    const bytes = new Uint8Array(size);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, this.expected);
    let mask = 0;
    for (const number of this.early.keys()) {
      const bit = number - this.expected - 1;
      if (bit < 32) mask |= 1 << bit;
    }
    view.setUint32(4, mask >>> 0);
    let at = 8;
    for (const [number, frame, packed, back] of parts) {
      view.setUint32(at, number);
      view.setUint16(at + 4, frame.length | (packed ? PACKED : 0));
      at += 6;
      if (packed) { view.setUint16(at, packed.length); bytes[at + 2] = back; at += 3; }
      bytes.set(packed || frame, at);
      at += (packed || frame).length;
    }
    this.ackAt = 0;
    this.channel.send(bytes);
    return true;
  }

  receive(bytes) {
    if (bytes.length < 8) return;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    const time = this.now();
    this.#confirmed(view.getUint32(0), view.getUint32(4), time);
    let newest = -1;
    for (let at = 8; at + 6 <= bytes.length;) {
      const number = view.getUint32(at);
      const length = view.getUint16(at + 4) & ~PACKED;
      const packed = view.getUint16(at + 4) & PACKED;
      at += 6;
      let size = length;
      let back = 0;
      if (packed) {
        if (at + 3 > bytes.length) break;
        size = view.getUint16(at);
        back = bytes[at + 2];
        at += 3;
      }
      if (at + size > bytes.length) break;
      const first = newest < 0;
      if (first) newest = number;
      if (number >= this.expected && number < this.expected + WINDOW && !this.early.has(number)) {
        const base = back ? this.history.get(number - back) || this.early.get(number - back) : NOTHING;
        const frame = !packed ? bytes.slice(at, at + size) : base && unpack(bytes.subarray(at, at + size), length, base);
        if (!frame) break;
        if (!first) this.stats.recovered++;
        this.early.set(number, frame);
      }
      at += size;
    }
    if (newest < 0) { this.#schedule(); return; }
    this.ackAt ||= time + ACK_MS;
    for (let frame; (frame = this.early.get(this.expected));) {
      this.history.set(this.expected, frame);
      this.history.delete(this.expected - HISTORY - 1);
      this.early.delete(this.expected++);
      this.deliver(frame);
    }
    if (this.early.size) { this.stats.late++; this.ackAt = time; } // something is missing: say so now
    this.#schedule();
  }

  #confirmed(expected, mask, time) {
    const confirm = (number) => {
      const entry = this.waiting.get(number);
      if (!entry) return;
      this.waiting.delete(number);
      const key = kind(entry.frame);
      if (!(this.bases.get(key)?.number > number)) {
        this.bases.delete(key); // to the end: the first one is the longest unused
        this.bases.set(key, { number, frame: entry.frame });
        if (this.bases.size > 64) this.bases.delete(this.bases.keys().next().value);
      }
      if (entry.times > 1) return; // which of them arrived is unknown
      const took = time - entry.first;
      this.spread += (Math.abs(took - this.rtt) - this.spread) / 8;
      this.rtt += (took - this.rtt) / 8;
    };
    if (expected > this.number) return; // not from us
    for (const number of this.waiting.keys()) { if (number >= expected) break; confirm(number); }
    let highest = -1;
    for (let bit = 0; bit < 32; bit++) if (mask & (1 << bit)) { highest = expected + 1 + bit; confirm(highest); }
    // Missing over there although something sent later arrived: lost, unless repeated since.
    for (const [number, entry] of this.waiting) {
      if (number > highest) break;
      if (time - entry.last > this.rtt * 0.8) { this.stats.resent++; if (!this.#message(number)) break; }
    }
  }

  #patience(entry) {
    const base = Math.max(12, this.rtt + 3 * this.spread);
    if (entry.times <= 2) return Math.min(base, EARLY_MS * entry.times);
    return Math.min(400, base * (1 + Math.max(0, entry.times - 2) / 2));
  }

  #schedule() {
    let due = this.ackAt || Infinity;
    let looked = 0;
    for (const entry of this.waiting.values()) {
      due = Math.min(due, entry.last === -Infinity ? this.now() + 5 : entry.last + this.#patience(entry));
      if (++looked >= RESEND_AT_ONCE) break;
    }
    if (due === Infinity || this.closed) return;
    if (this.timer !== null) {
      if (this.timerAt <= due) return;
      this.cancel.call(globalThis, this.timer);
    }
    this.timerAt = due;
    this.timer = this.later.call(globalThis, () => { this.timer = null; this.#due(); }, Math.max(0, due - this.now()));
  }

  #due() {
    if (this.closed) return;
    const time = this.now();
    let looked = 0;
    for (const [number, entry] of this.waiting) {
      if (++looked > RESEND_AT_ONCE) break;
      if (entry.last + this.#patience(entry) > time) continue;
      this.stats.resent++;
      if (!this.#message(number)) break;
    }
    if (this.ackAt && this.ackAt <= time && !this.#message(-1)) this.ackAt = time + ACK_MS;
    this.#schedule();
  }

  close() {
    this.closed = true;
    if (this.timer !== null) this.cancel.call(globalThis, this.timer);
  }
}
