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
// length set, u16 packed size, u8 distance back to the frame it is the difference from (0: from zeros;
// otherwise a frame the other side confirmed, or one earlier in the same message) and the packed difference.
const MESSAGE_SIZE = 1100; // fits one network packet
const PACKED = 0x8000;
const REPEATS = 6; // times a frame travels along with newer ones; after that only the timer resends it
const EARLY_MS = 8; // a second copy of the newest frame after this long, a third after twice that: games that wait
// for each other send nothing new while a frame is missing, so there would be no next message to bring it. Older
// frames travel along with newer ones instead: on a busy Wi-Fi every extra message costs airtime.
const ACK_MS = 8; // confirm after this long if nothing else is being sent
const WINDOW = 1024; // frames ahead of the expected one that are kept
const MAX_BUFFERED = 1200; // about one message: while the browser holds back more, frames wait here and leave together
const KEEPING_UP = 256; // the browser holds back less than this: there is room for repeats and early copies
const HISTORY = 255; // frames kept as a base for differences
const RESEND_AT_ONCE = 64; // oldest unconfirmed frames looked at for sending again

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
    this.retryAt = 0; // when to try again after the browser had no room
    this.timer = null;
    this.timerAt = 0;
    this.stats = { repeated: 0, resent: 0, recovered: 0, late: 0 };
  }

  send(frame) {
    const number = this.number++;
    this.waiting.set(number, { number, frame, sent: 0, last: -Infinity, times: 0, now: true });
    this.#flush();
  }

  // Sends what is due: frames not sent yet and ones to send again (marked now), then repeats of the latest
  // unconfirmed ones in the room left. While the browser holds back messages, frames gather and leave
  // together: one message carries many of them.
  #flush() {
    for (let messages = 0; messages < 4; messages++) {
      const due = [];
      for (const entry of this.waiting.values()) if (entry.now) due.push(entry);
      if (!due.length && !(this.ackAt && this.ackAt <= this.now())) break;
      if (messages && !due.length) break;
      if (!this.#message(due)) {
        this.retryAt = this.now() + 5;
        if (this.ackAt) this.ackAt = Math.max(this.ackAt, this.retryAt);
        this.#whenRoom();
        break;
      }
    }
    this.#schedule();
  }

  #whenRoom() {
    const { channel } = this;
    if (this.waitingForRoom || !channel.addEventListener) return;
    this.waitingForRoom = true;
    channel.bufferedAmountLowThreshold = MAX_BUFFERED / 2;
    channel.addEventListener('bufferedamountlow', () => { this.waitingForRoom = false; if (!this.closed) this.#flush(); }, { once: true });
  }

  // One message: frames from due, oldest first, then repeats, newest first. False if the browser has no room.
  #message(due) {
    const queued = this.channel.bufferedAmount;
    if (queued > MAX_BUFFERED) return false;
    const time = this.now();
    const parts = [];
    const included = new Set();
    let size = 8;
    const inMessage = new Map(); // kind -> { number, frame } of a frame earlier in this message
    const add = (entry) => {
      const { frame, number } = entry;
      // From a confirmed frame, or from an older one earlier in this message: never from one that may be lost.
      let base = null;
      for (const option of [this.bases.get(kind(frame)), inMessage.get(kind(frame))]) {
        if (option && number > option.number && number - option.number <= HISTORY && !(base?.number > option.number)) base = option;
      }
      const back = base ? number - base.number : 0;
      const packed = pack(frame, back ? base.frame : NOTHING);
      const cost = packed ? 9 + packed.length : 6 + frame.length;
      if (parts.length && size + cost > MESSAGE_SIZE) return false;
      parts.push([number, frame, packed, back]);
      if (!(inMessage.get(kind(frame))?.number > number)) inMessage.set(kind(frame), { number, frame });
      included.add(entry);
      size += cost;
      if (!entry.times) entry.sent = time;
      entry.last = time;
      entry.times++;
      entry.now = false;
      return true;
    };
    for (const entry of due) if (!add(entry)) break;
    // Repeats only while the connection keeps up: on a slow one they would take the room of new frames.
    if (due.length && queued < KEEPING_UP && size < MESSAGE_SIZE - 40) {
      const recent = [...this.waiting.values()].slice(-64).reverse();
      let misses = 0;
      for (const entry of recent) {
        if (included.has(entry) || entry.times > REPEATS || entry.now) continue;
        if (add(entry)) this.stats.repeated++; else if (++misses >= 2) break;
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
    if (newest < 0) { this.#flush(); return; }
    this.ackAt ||= time + ACK_MS;
    for (let frame; (frame = this.early.get(this.expected));) {
      this.history.set(this.expected, frame);
      this.history.delete(this.expected - HISTORY - 1);
      this.early.delete(this.expected++);
      this.deliver(frame);
    }
    if (this.early.size) { this.stats.late++; this.ackAt = time; } // something is missing: say so now
    if (this.ackAt <= time) this.#flush(); else this.#schedule();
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
      // From the first copy: later ones may be what arrived, so this is on the high side, and includes any
      // time spent waiting in the browser, which is what resending should wait for anyway.
      if (!entry.times) return;
      const took = time - entry.sent;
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
      if (entry.times && !entry.now && time - entry.last > this.rtt * 0.8) { this.stats.resent++; entry.now = true; }
    }
  }

  #patience(entry) {
    const base = Math.max(12, this.rtt + 3 * this.spread);
    // Early copies only while the connection keeps up.
    if (entry.times <= 2 && entry.number === this.number - 1 && this.channel.bufferedAmount < KEEPING_UP) return Math.min(base, EARLY_MS * entry.times);
    return Math.min(3000, base * (1 + Math.max(0, entry.times - 2) / 2));
  }

  #schedule() {
    if (this.closed) return;
    let due = this.ackAt || Infinity;
    let looked = 0;
    for (const entry of this.waiting.values()) {
      // Waiting to be sent: the browser had no room for it.
      due = Math.min(due, entry.now || !entry.times ? this.retryAt : entry.last + this.#patience(entry));
      if (++looked >= RESEND_AT_ONCE) break;
    }
    if (due === Infinity) return;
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
    for (const entry of this.waiting.values()) {
      if (++looked > RESEND_AT_ONCE) break;
      if (entry.now || !entry.times || entry.last + this.#patience(entry) > time) continue;
      if (entry.times) this.stats.resent++;
      entry.now = true;
    }
    this.#flush();
  }

  close() {
    this.closed = true;
    if (this.timer !== null) this.cancel.call(globalThis, this.timer);
  }
}
