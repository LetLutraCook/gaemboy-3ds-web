// A multiplayer room: hands out console addresses and passes wireless frames between its members.
// The same code runs in the browser of the player who creates a room (GitHub Pages, WebRTC) and in
// the Node server (server/server.mjs, WebSocket). A frame is a Uint8Array whose first byte is its
// type; HELLO, WELCOME, MEMBERS and ERROR carry JSON. WIFI and GAME are made by the emulator
// (src/network/room_member_web.cpp): wifi = type, packet type, channel, 6 bytes sender, 6 bytes
// receiver, data. STALL (from a member) and HOLD (to a member) carry one byte, 1 or 0: while a
// member's emulator is stuck, for instance compiling shaders, the members it is playing with wait,
// because their games would otherwise count those seconds as a lost connection.
export const PROTOCOL = 1;
export const T = { HELLO: 1, WIFI: 2, GAME: 3, PING: 4, WELCOME: 5, MEMBERS: 6, ERROR: 7, STALL: 8, HOLD: 9 };
export const MAX_FRAME = 8192;
const WIFI_HEADER = 15;
const MAX_MEMBERS = 16; // a 3DS local network has at most 16 consoles
const MAX_FRAMES_PER_SECOND = 4000; // games send a few hundred
const DATA = 1; // packet types, as in Azahar's WifiPacket
const DEAUTHENTICATION = 4;
const PLAYING_MS = 3000; // two members play together if game data passed this recently

const encoder = new TextEncoder();
const decoder = new TextDecoder();
export function encode(type, value) {
  const body = encoder.encode(JSON.stringify(value));
  const frame = new Uint8Array(1 + body.length);
  frame[0] = type;
  frame.set(body, 1);
  return frame;
}
export const decode = (frame) => JSON.parse(decoder.decode(frame.subarray(1)));

// No letters or digits that look alike.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function randomCode(length = 6) {
  let code = '';
  while (code.length < length) {
    const [n] = crypto.getRandomValues(new Uint8Array(1));
    if (n < ALPHABET.length * 8) code += ALPHABET[n % ALPHABET.length];
  }
  return code;
}
export const cleanCode = (text) => String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
const cleanName = (text, length = 20) => String(text || '').replace(/[\p{C}]/gu, '').trim().slice(0, length);

const macKey = (bytes, at = 0) => {
  let key = '';
  for (let i = 0; i < 6; i++) key += bytes[at + i].toString(16).padStart(2, '0');
  return key;
};
const isBroadcast = (frame) => {
  for (let i = 9; i < 15; i++) if (frame[i] !== 0xff) return false;
  return true;
};

export class Room {
  constructor(code, { onEmpty, maxMembers = MAX_MEMBERS } = {}) {
    this.code = code;
    this.members = new Map(); // address -> member
    this.onEmpty = onEmpty;
    this.maxMembers = maxMembers;
  }

  // peer: { send(frame), close() }. Returns { receive(frame), close() } for the transport to call.
  connect(peer) {
    const member = { peer, key: null, name: '', game: null, second: 0, frames: 0, seen: Date.now(),
      heard: new Map(), // member -> when its game data last reached this one
      holding: null, // members waiting for this one
      holds: 0 }; // members this one is waiting for
    return {
      member,
      receive: (frame) => this.#receive(member, frame),
      close: () => this.#remove(member),
    };
  }

  #fail(member, reason) {
    member.peer.send(encode(T.ERROR, { reason }));
    this.#remove(member);
    member.peer.close();
  }

  #receive(member, frame) {
    if (member.gone || !frame.length) return;
    const second = Math.floor(Date.now() / 1000);
    member.seen = Date.now();
    if (second !== member.second) { member.second = second; member.frames = 0; }
    if (++member.frames > MAX_FRAMES_PER_SECOND || frame.length > MAX_FRAME) {
      this.#fail(member, 'flood');
      return;
    }
    const type = frame[0];
    if (!member.key) {
      if (type === T.HELLO) this.#hello(member, frame);
      return;
    }
    if (type === T.WIFI) this.#wifi(member, frame);
    else if (type === T.PING) member.peer.send(frame);
    else if (type === T.STALL) this.#stall(member, frame[1] === 1);
    else if (type === T.GAME && frame.length >= 9) {
      const id = [...frame.subarray(1, 9)].reverse().map((b) => b.toString(16).padStart(2, '0')).join('');
      member.game = /^0+$/.test(id) ? null : { id, name: cleanName(decoder.decode(frame.subarray(9, 265))) };
      this.#announce();
    }
  }

  #hello(member, frame) {
    let hello;
    try { hello = decode(frame); } catch { hello = null; }
    if (hello?.protocol !== PROTOCOL) return this.#fail(member, 'version');
    if (this.members.size >= this.maxMembers) return this.#fail(member, 'full');
    // Nintendo's address range, like the consoles.
    const mac = new Uint8Array([0x00, 0x1f, 0x32, 0, 0, 0]);
    do {
      crypto.getRandomValues(mac.subarray(3));
    } while (this.members.has(macKey(mac)));
    member.key = macKey(mac);
    member.mac = mac;
    member.name = cleanName(hello.name) || `Player ${this.members.size + 1}`;
    this.members.set(member.key, member);
    member.peer.send(encode(T.WELCOME, { protocol: PROTOCOL, code: this.code, mac: [...mac] }));
    this.#announce();
  }

  #wifi(member, frame) {
    // Members only speak for themselves.
    if (frame.length <= WIFI_HEADER || macKey(frame, 3) !== member.key) return;
    const deliver = (other) => {
      if (!other || other === member) return;
      if (frame[1] === DATA) other.heard.set(member, member.seen);
      other.peer.send(frame);
    };
    if (isBroadcast(frame)) this.members.forEach(deliver);
    else deliver(this.members.get(macKey(frame, 9)));
  }

  #stall(member, stalled) {
    if (stalled === !!member.holding) return;
    const hold = (other, change) => {
      other.holds += change;
      if (!other.gone && other.holds === (change > 0 ? 1 : 0)) other.peer.send(new Uint8Array([T.HOLD, other.holds]));
    };
    if (stalled) {
      member.holding = [...this.members.values()].filter((other) => other !== member &&
        Math.max(other.heard.get(member) || 0, member.heard.get(other) || 0) > Date.now() - PLAYING_MS);
      for (const other of member.holding) hold(other, 1);
    } else {
      const released = member.holding;
      member.holding = null;
      for (const other of released) hold(other, -1);
    }
  }

  #announce() {
    const list = [...this.members.values()].map(({ name, game, key }) => ({ name, game, key }));
    const frame = encode(T.MEMBERS, list);
    for (const member of this.members.values()) member.peer.send(frame);
  }

  #remove(member) {
    if (member.gone) return;
    member.gone = true;
    if (!member.key) return;
    this.members.delete(member.key);
    this.#stall(member, false);
    for (const other of this.members.values()) other.heard.delete(member);
    // Tell the console hosting the game's network that this one is gone, as a console does when it
    // leaves by itself; otherwise the game keeps waiting for it.
    const bye = new Uint8Array(WIFI_HEADER + 2);
    bye[0] = T.WIFI;
    bye[1] = DEAUTHENTICATION;
    bye.set(member.mac, 3);
    bye.fill(0xff, 9, 15);
    for (const other of this.members.values()) other.peer.send(bye);
    if (this.members.size) this.#announce();
    else this.onEmpty?.();
  }

  // Drops members that have been silent for too long (their pings stopped without a close).
  prune(timeoutMs = 90000) {
    for (const member of [...this.members.values()]) {
      if (Date.now() - member.seen > timeoutMs) { this.#remove(member); member.peer.close(); }
    }
  }

  close() {
    for (const member of [...this.members.values()]) member.peer.close();
    this.members.clear();
  }
}

// The players on one network who chose "Play nearby": it lists them to each other and passes on
// "may I join you?" and the answer, which carries the code of the room to meet in. Like Room, it
// runs in one player's browser (GitHub Pages) or in the server. Messages are JSON objects:
//   to it:   me {name, game, players}, ask {to}, cancel {to}, answer {to, ok, code}
//   from it: list {you, players: [{id, name, game, players}]}, ask / cancel {from}, answer {from, ok, code}
export const MAX_LOBBY_MESSAGE = 1024;
const MAX_LOBBY = 16;
const LOBBY_SILENCE_MS = 25000; // everyone says "me" every few seconds
export class Lobby {
  constructor({ onEmpty } = {}) {
    this.members = new Map(); // id -> member
    this.onEmpty = onEmpty;
  }

  // peer: { send(message), close() }. Returns { receive(message), close() }.
  connect(peer) {
    const member = { id: randomCode(10), peer, name: '', game: '', players: 0, listed: false,
      asked: new Set(), seen: Date.now(), second: 0, messages: 0 };
    if (this.members.size >= MAX_LOBBY) {
      setTimeout(() => peer.close());
      return { receive() {}, close() {} };
    }
    this.members.set(member.id, member);
    return { receive: (message) => this.#receive(member, message), close: () => this.#remove(member) };
  }

  #receive(member, message) {
    if (!this.members.has(member.id) || !message || typeof message !== 'object') return;
    member.seen = Date.now();
    const second = Math.floor(member.seen / 1000);
    if (second !== member.second) { member.second = second; member.messages = 0; }
    if (++member.messages > 20) { this.#remove(member); member.peer.close(); return; }
    if (message.t === 'me') {
      const before = JSON.stringify(this.#card(member));
      member.name = cleanName(message.name) || 'Player';
      member.game = cleanName(message.game, 40);
      member.players = Math.min(MAX_MEMBERS, Math.max(0, Math.floor(Number(message.players)) || 0));
      if (!member.listed || JSON.stringify(this.#card(member)) !== before) {
        member.listed = true;
        this.#announce();
      }
      return;
    }
    const other = this.members.get(message.to);
    if (!member.listed || !other?.listed || other === member) return;
    if (message.t === 'ask') {
      member.asked.add(other.id);
      other.peer.send({ t: 'ask', from: member.id });
    } else if (message.t === 'cancel') {
      if (member.asked.delete(other.id)) other.peer.send({ t: 'cancel', from: member.id });
    } else if (message.t === 'answer' && other.asked.delete(member.id)) { // only to who asked
      const code = cleanCode(message.code);
      const ok = message.ok === true && code.length >= 4;
      other.peer.send({ t: 'answer', from: member.id, ok, code: ok ? code : '' });
    }
  }

  #card({ id, name, game, players }) { return { id, name, game, players }; }

  #announce() {
    const listed = [...this.members.values()].filter((member) => member.listed);
    for (const member of listed) {
      member.peer.send({ t: 'list', you: member.id,
        players: listed.filter((other) => other !== member).map((other) => this.#card(other)) });
    }
  }

  #remove(member) {
    if (!this.members.delete(member.id)) return;
    for (const other of this.members.values()) other.asked.delete(member.id);
    this.#announce();
    if (!this.members.size) this.onEmpty?.();
  }

  // Members whose connection died without saying so.
  prune(now = Date.now()) {
    for (const member of [...this.members.values()]) {
      if (now - member.seen > LOBBY_SILENCE_MS) { this.#remove(member); member.peer.close(); }
    }
  }
}

// What devices behind the same router have in common: the IPv4 address, or the first half of an
// IPv6 address (the second half is the device). Null if it says nothing, e.g. a hidden address.
export function networkOf(address) {
  let text = String(address || '').toLowerCase().replace(/^::ffff:(?=\d+\.)/, '').replace(/%.*$/, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(text)) return text;
  if (!/^[0-9a-f:]+$/.test(text) || !text.includes(':')) return null;
  const [head, tail] = text.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  if (text.includes('::')) while (left.length + right.length < 8) left.push('0');
  const parts = [...left, ...right];
  return parts.length === 8 ? parts.slice(0, 4).map((part) => parseInt(part, 16).toString(16)).join(':') : null;
}
export const isPrivateAddress = (address) => {
  const text = String(address || '').toLowerCase().replace(/^::ffff:(?=\d+\.)/, '');
  return /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(text) ||
    /^(::1$|f[cd][0-9a-f]{2}:|fe[89ab][0-9a-f]:)/.test(text);
};
