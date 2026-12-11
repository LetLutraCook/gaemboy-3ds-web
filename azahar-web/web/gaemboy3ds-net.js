// Connections to a multiplayer room. multiplayer.json, next to the page, chooses how:
//   { "mode": "p2p", "signal": "wss://...", "ice": [...] }   no server of ours (GitHub Pages): the
//       browser that creates the room runs it, and the others connect to that browser directly
//       with WebRTC. A PeerJS-compatible broker only introduces them to each other.
//   { "mode": "server", "url": "multiplayer" }   a WebSocket to server/server.mjs (relative to the
//       page, or a full wss:// address), which runs the rooms and relays everything.
import { PROTOCOL, Room, T, decode, encode, isPrivateAddress, networkOf, randomCode } from './gaemboy3ds-room.js?v=37';
import { RepeatLink } from './gaemboy3ds-repeat.js?v=37';

const CONNECT_TIMEOUT_MS = 20000;
const PEER_PREFIX = 'gaemboy3ds-';
// What a running game waits for goes over a second channel that makes up for lost packets by itself
// (gaemboy3ds-repeat.js), the rest over the reliable one. Each side uses the second one only after the
// other has announced on the first that it has it: pages of an older version ignore the announcement.
const QUICK = 13; // a frame between two links, next to the types of gaemboy3ds-room.js
const QUICK_ID = 100;
const QUICK_TYPES = new Set([T.WIFI, T.PING, T.STALL, T.HOLD]);

export class NetError extends Error {
  constructor(reason) { super(reason); this.reason = reason; }
}

export async function loadConfig() {
  const response = await fetch('./multiplayer.json', { cache: 'no-cache' });
  if (!response.ok) throw new NetError('config');
  return response.json();
}

const timeout = (promise, reason, ms = CONNECT_TIMEOUT_MS) => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, fail) => { timer = setTimeout(() => fail(new NetError(reason)), ms); }),
  ]).finally(() => clearTimeout(timer));
};

// ---------------------------------------------------------------- introductions (PeerJS protocol)
class Broker {
  constructor(config, id) {
    this.config = config;
    this.id = id;
    this.token = randomCode(10);
    this.handlers = new Set();
    this.backlog = []; // messages from before there was a handler
    this.closed = false;
  }

  open() {
    return new Promise((ok, fail) => {
      const query = new URLSearchParams({
        key: this.config.key || 'peerjs', id: this.id, token: this.token, version: '1.5.4',
      });
      const ws = new WebSocket(`${this.config.signal}?${query}`);
      this.ws = ws;
      ws.onmessage = ({ data }) => {
        let message;
        try { message = JSON.parse(data); } catch { return; }
        if (message.type === 'OPEN') ok(this);
        else if (message.type === 'ID-TAKEN') fail(new NetError('taken'));
        else if (message.type === 'ERROR' || message.type === 'INVALID-KEY') fail(new NetError('broker'));
        else if (!this.handlers.size) this.backlog.push(message);
        else for (const handler of this.handlers) handler(message);
      };
      ws.onclose = () => {
        clearInterval(this.beat);
        fail(new NetError('broker'));
        // A host keeps listening for players: come back under the same id. The game is not affected.
        if (this.keep && !this.closed) setTimeout(() => { if (!this.closed) this.open().catch(() => {}); }, 5000);
      };
      clearInterval(this.beat);
      this.beat = setInterval(() => this.send({ type: 'HEARTBEAT' }), 5000);
    });
  }

  send(message) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
  }

  close() {
    this.closed = true;
    clearInterval(this.beat);
    this.ws?.close();
  }
}

// One WebRTC connection; calls back when its data channel opens and closes.
class PeerLink {
  // allow(address), if given, limits which addresses of the other side are tried.
  constructor(broker, remote, ice, { onOpen, onFrame, onClose, allow }) {
    this.allow = allow;
    this.broker = broker;
    this.remote = remote;
    this.callbacks = { onOpen, onFrame, onClose };
    this.early = []; // candidates that arrived before the description
    this.connectionId = `dc_${randomCode(12).toLowerCase()}`; // the caller's is used by both sides
    this.pc = new RTCPeerConnection({ iceServers: ice });
    this.pc.onicecandidate = ({ candidate }) => {
      if (candidate) this.#signal('CANDIDATE', { candidate: candidate.toJSON() });
    };
    this.pc.onconnectionstatechange = () => {
      if (['failed', 'closed'].includes(this.pc.connectionState)) this.close();
    };
    this.pc.ondatachannel = ({ channel }) => this.#use(channel);
    const quick = this.pc.createDataChannel('quick', { negotiated: true, id: QUICK_ID, ordered: false, maxRetransmits: 0 });
    quick.binaryType = 'arraybuffer';
    this.quick = new RepeatLink(quick, (frame) => this.callbacks.onFrame(frame));
    quick.onmessage = ({ data }) => { if (data instanceof ArrayBuffer && !this.closed) this.quick.receive(new Uint8Array(data)); };
    this.quickChannel = quick;
  }

  // In the shape PeerJS itself uses: the public broker disconnects whoever sends anything else.
  #signal(type, payload) {
    const { connectionId } = this;
    const full = { ...payload, type: 'data', connectionId };
    if (type === 'OFFER') Object.assign(full, { label: connectionId, reliable: true, serialization: 'raw' });
    this.broker.send({ type, dst: this.remote, payload: full });
  }

  #use(channel) {
    this.channel = channel;
    channel.binaryType = 'arraybuffer';
    channel.onopen = () => {
      channel.send(new Uint8Array([QUICK]));
      this.callbacks.onOpen?.(this);
    };
    channel.onmessage = ({ data }) => {
      if (!(data instanceof ArrayBuffer)) return;
      const frame = new Uint8Array(data);
      if (frame[0] === QUICK) this.quickReady = true; else this.callbacks.onFrame(frame);
    };
    channel.onclose = () => this.close();
  }

  async call() {
    this.#use(this.pc.createDataChannel('room', { ordered: true }));
    await this.pc.setLocalDescription();
    this.#signal('OFFER', { sdp: this.pc.localDescription.toJSON() });
  }

  async handle({ type, payload }) {
    if (this.closed) return;
    if (type === 'OFFER' && payload.connectionId) this.connectionId = payload.connectionId;
    if (type === 'CANDIDATE') {
      if (!this.#allowed(payload.candidate?.candidate)) return;
      if (this.pc.remoteDescription) await this.pc.addIceCandidate(payload.candidate).catch(() => {});
      else this.early.push(payload.candidate);
      return;
    }
    if (type !== 'OFFER' && type !== 'ANSWER') return;
    const sdp = String(payload.sdp.sdp).split('\r\n')
      .filter((line) => !line.startsWith('a=candidate:') || this.#allowed(line.slice(2))).join('\r\n');
    await this.pc.setRemoteDescription({ type: type.toLowerCase(), sdp });
    for (const candidate of this.early.splice(0)) await this.pc.addIceCandidate(candidate).catch(() => {});
    if (type === 'OFFER') {
      await this.pc.setLocalDescription();
      this.#signal('ANSWER', { sdp: this.pc.localDescription.toJSON() });
    }
  }

  #allowed(candidate) {
    return !this.allow || !candidate || this.allow(candidate.split(' ')[4]);
  }

  send(frame) {
    if (this.channel?.readyState !== 'open') return;
    if (this.quickReady && QUICK_TYPES.has(frame[0]) && this.quickChannel.readyState === 'open') this.quick.send(frame);
    else this.channel.send(frame);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    // Let what was just sent (an error, for instance) leave first.
    setTimeout(() => { this.quick.close(); this.pc.close(); }, 200);
    this.callbacks.onClose?.(this);
  }
}

// ---------------------------------------------------------------- transports
// Each resolves to { send(frame), close() } and reports through onFrame(frame) and onClose().
async function hostPeers(config, { onFrame, onClose }) {
  if (!globalThis.RTCPeerConnection) throw new NetError('webrtc');
  let broker;
  let code;
  for (let attempt = 0; ; attempt++) {
    code = randomCode();
    broker = new Broker(config, PEER_PREFIX + code);
    try {
      await timeout(broker.open(), 'broker');
      break;
    } catch (err) {
      broker.close();
      if (err.reason !== 'taken' || attempt >= 3) throw err;
    }
  }
  return hostRoom(broker, config, code, { onFrame, onClose }).seat;
}

// Runs a room in this page. The seat is the hosting player's own, without a network in between.
// With lingers, the room goes on without that player for as long as others are in it.
function hostRoom(broker, config, code, { onFrame, onClose, allow }, lingers = false) {
  broker.keep = true;
  const room = new Room(code);
  const links = answerPeers(broker, config, (link) => room.connect(link), allow);
  let left = false;
  const close = () => {
    clearInterval(pruning);
    broker.close();
    for (const link of [...links.values()]) link.close();
  };
  const pruning = setInterval(() => {
    room.prune();
    if (left && !room.members.size) close();
  }, 5000);
  const own = room.connect({ send: (frame) => onFrame(frame), close: () => { close(); onClose(); } });
  const seat = {
    send: (frame) => own.receive(frame),
    close: () => {
      if (left) return;
      left = true;
      own.close();
      if (!lingers || !room.members.size) close();
    },
  };
  return { room, seat };
}

// Takes the connections of everyone who calls this broker id; connect(link) gives each its seat.
function answerPeers(broker, config, connect, allow) {
  const links = new Map();
  const handler = (message) => {
    if (!message.src || !message.payload) return;
    let link = links.get(message.src);
    if (!link) {
      if (message.type !== 'OFFER' && message.type !== 'CANDIDATE') return;
      if (links.size >= 32) return;
      let seat;
      link = new PeerLink(broker, message.src, config.ice, {
        onFrame: (frame) => seat.receive(frame),
        onClose: () => { links.delete(message.src); seat.close(); },
        allow,
      });
      seat = connect(link);
      links.set(message.src, link);
    }
    link.handle(message).catch(() => link.close());
  };
  broker.handlers.add(handler);
  broker.backlog.splice(0).forEach(handler);
  return links;
}

async function joinPeer(config, code, { onFrame, onClose, allow }, ms = CONNECT_TIMEOUT_MS) {
  if (!globalThis.RTCPeerConnection) throw new NetError('webrtc');
  const broker = new Broker(config, PEER_PREFIX + randomCode(12));
  let link;
  try {
    await timeout(broker.open(), 'broker');
    let answered = false;
    await timeout(new Promise((ok, fail) => {
      link = new PeerLink(broker, PEER_PREFIX + code, config.ice, {
        onOpen: ok,
        onFrame,
        allow,
        onClose: () => { fail(new NetError('blocked')); if (link.opened) onClose(); },
      });
      broker.handlers.add((message) => {
        if (message.src !== PEER_PREFIX + code) return;
        if (message.type === 'EXPIRE') { if (!answered) fail(new NetError('not-found')); return; }
        if (message.type === 'ANSWER') answered = true;
        link.handle(message).catch(() => link.close());
      });
      link.call().catch(fail);
    }), 'timeout', ms).catch((err) => {
      throw err.reason === 'timeout' ? new NetError(answered ? 'blocked' : 'not-found') : err;
    });
    link.opened = true;
  } catch (err) {
    link?.close();
    throw err;
  } finally {
    broker.close(); // only needed for the introduction
  }
  return { send: (frame) => link.send(frame), close: () => link.close() };
}

async function joinServer(config, { code, nearby }, { onFrame, onClose }) {
  const url = new URL(config.url, location.href);
  url.protocol = url.protocol.replace('http', 'ws');
  if (nearby) url.searchParams.set('nearby', '1');
  else if (code) url.searchParams.set('room', code);
  const ws = new WebSocket(url);
  ws.binaryType = 'arraybuffer';
  let opened = false;
  ws.onmessage = ({ data }) => { if (data instanceof ArrayBuffer) onFrame(new Uint8Array(data)); };
  await timeout(new Promise((ok, fail) => {
    ws.onopen = () => { opened = true; ok(); };
    ws.onclose = () => { if (opened) onClose(); else fail(new NetError('server')); };
  }), 'server').catch((err) => { ws.close(); throw err; });
  return { send: (frame) => { if (ws.readyState === WebSocket.OPEN) ws.send(frame); }, close: () => ws.close() };
}

// ---------------------------------------------------------------- nearby
// Like consoles in the same place: everyone on one network whose game uses local wireless is in one
// room, without a code. With a server of ours, it groups them by address. Without one, the pages learn
// the address their network has on the internet, and the first page takes a broker id made from it and
// runs the room; the others connect to that page.
const NEARBY_SLOTS = 3; // other ids, for when a device that cannot be reached has the first
const NEARBY_JOIN_MS = 8000;
const NEARBY_AGAIN_MS = 30000;

async function publicNetwork(ice) {
  if (!globalThis.RTCPeerConnection) throw new NetError('webrtc');
  const pc = new RTCPeerConnection({ iceServers: ice });
  try {
    let other = null; // IPv6: used only if there is no IPv4, so that all devices choose alike
    return await new Promise((ok, fail) => {
      const done = () => (other ? ok(other) : fail(new NetError('network')));
      setTimeout(done, 5000);
      pc.onicecandidate = ({ candidate }) => {
        if (!candidate) { done(); return; }
        const parts = candidate.candidate.split(' ');
        if (parts[7] !== 'srflx') return;
        const network = networkOf(parts[4]);
        if (network && !network.includes(':')) ok(network);
        else other ||= network;
      };
      pc.createDataChannel('x');
      pc.setLocalDescription().catch(() => fail(new NetError('webrtc')));
    });
  } finally {
    pc.close();
  }
}

async function nearbyId(network) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`gaemboy3ds nearby ${network}`)));
  return `near2-${[...bytes.subarray(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

async function nearbyPeers(config, hooks) {
  const network = await publicNetwork(config.ice);
  const allow = (address) => /\.local$/i.test(address) || isPrivateAddress(address) || networkOf(address) === network;
  const id = await nearbyId(network);
  let mine = null; // the first free id, held while looking at the others
  let problem;
  for (let slot = 0; slot < NEARBY_SLOTS; slot++) {
    const broker = new Broker(config, `${PEER_PREFIX}${id}-${slot}`);
    try {
      await timeout(broker.open(), 'broker');
      if (mine) broker.close(); else mine = { broker, slot };
      continue;
    } catch (err) {
      broker.close();
      if (err.reason !== 'taken') { mine?.broker.close(); throw err; }
    }
    try {
      const joined = await joinPeer(config, `${id}-${slot}`, { ...hooks, allow }, NEARBY_JOIN_MS);
      mine?.broker.close();
      return joined;
    } catch (err) {
      problem = err;
    }
  }
  if (!mine) throw problem;
  const { room, seat } = hostRoom(mine.broker, config, randomCode(), { ...hooks, allow }, true);
  // Alone under a spare id: look again now and then, the others may be under the first one by now.
  const again = setInterval(() => { if (mine.slot > 0 && room.members.size < 2) hooks.onClose(); }, NEARBY_AGAIN_MS);
  return { send: seat.send, close: () => { clearInterval(again); seat.close(); } };
}

// ---------------------------------------------------------------- session
// A seat in a room. Events: onWelcome({code, mac}), onMembers(list), onWifi(frame), onPing(ms),
// onHold(held): another player's emulator is stuck, wait for it / go on,
// onEnd(reason): the connection is over ('left' when leave() was called).
export class Session {
  constructor(events) {
    this.events = events;
  }

  // nearby: the room of this network. Otherwise the room with this code, or a new one.
  async start({ code = null, nearby = false, name = '', game = null }) {
    const config = await loadConfig();
    let settle;
    const welcomed = new Promise((ok, fail) => { settle = { ok, fail }; });
    welcomed.catch(() => {});
    const hooks = {
      onFrame: (frame) => this.#frame(frame, settle),
      onClose: () => { settle.fail(new NetError('lost')); this.#end('lost'); },
    };
    this.transport = config.mode === 'server' ? await joinServer(config, { code, nearby }, hooks)
      : nearby ? await nearbyPeers(config, hooks)
      : code ? await joinPeer(config, code, hooks) : await hostPeers(config, hooks);
    if (this.ended) { this.transport.close(); throw new NetError('left'); }
    this.transport.send(encode(T.HELLO, { protocol: PROTOCOL, name }));
    try {
      await timeout(welcomed, 'timeout');
    } catch (err) {
      this.#end(err.reason);
      throw err;
    }
    if (game) this.send(game);
    this.pinger = setInterval(() => {
      const ping = new Uint8Array(9);
      ping[0] = T.PING;
      new DataView(ping.buffer).setFloat64(1, performance.now());
      this.send(ping);
    }, 2000);
  }

  #frame(frame, settle) {
    switch (frame[0]) {
      case T.WIFI: this.events.onWifi?.(frame); break;
      case T.WELCOME: {
        const welcome = decode(frame);
        this.events.onWelcome?.(welcome);
        settle.ok(welcome);
        break;
      }
      case T.HOLD: this.events.onHold?.(frame[1] === 1); break;
      case T.MEMBERS: this.events.onMembers?.(decode(frame)); break;
      case T.PING:
        if (frame.length === 9) {
          const sent = new DataView(frame.buffer, frame.byteOffset).getFloat64(1);
          this.events.onPing?.(performance.now() - sent);
        }
        break;
      case T.ERROR: {
        const { reason } = decode(frame);
        settle.fail(new NetError(reason));
        this.#end(reason);
        break;
      }
      default: break;
    }
  }

  send(frame) {
    if (!this.ended) this.transport?.send(frame);
  }

  #end(reason) {
    if (this.ended) return;
    this.ended = true;
    clearInterval(this.pinger);
    this.transport?.close();
    this.events.onEnd?.(reason);
  }

  leave() {
    this.#end('left');
  }
}
