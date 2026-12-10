// Connections to a multiplayer room. multiplayer.json, next to the page, chooses how:
//   { "mode": "p2p", "signal": "wss://...", "ice": [...] }   no server of ours (GitHub Pages): the
//       browser that creates the room runs it, and the others connect to that browser directly
//       with WebRTC. A PeerJS-compatible broker only introduces them to each other.
//   { "mode": "server", "url": "multiplayer" }   a WebSocket to server/server.mjs (relative to the
//       page, or a full wss:// address), which runs the rooms and relays everything.
import { PROTOCOL, Room, T, decode, encode, randomCode } from './gaemboy3ds-room.js?v=32';

const CONNECT_TIMEOUT_MS = 20000;
const PEER_PREFIX = 'gaemboy3ds-';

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
  constructor(broker, remote, ice, { onOpen, onFrame, onClose }) {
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
    channel.onopen = () => this.callbacks.onOpen?.(this);
    channel.onmessage = ({ data }) => {
      if (data instanceof ArrayBuffer) this.callbacks.onFrame(new Uint8Array(data));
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
      if (this.pc.remoteDescription) await this.pc.addIceCandidate(payload.candidate).catch(() => {});
      else this.early.push(payload.candidate);
      return;
    }
    if (type !== 'OFFER' && type !== 'ANSWER') return;
    await this.pc.setRemoteDescription({ type: type.toLowerCase(), sdp: payload.sdp.sdp });
    for (const candidate of this.early.splice(0)) await this.pc.addIceCandidate(candidate).catch(() => {});
    if (type === 'OFFER') {
      await this.pc.setLocalDescription();
      this.#signal('ANSWER', { sdp: this.pc.localDescription.toJSON() });
    }
  }

  send(frame) {
    if (this.channel?.readyState === 'open') this.channel.send(frame);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    // Let what was just sent (an error, for instance) leave first.
    setTimeout(() => this.pc.close(), 200);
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
  broker.keep = true;
  const room = new Room(code);
  const links = new Map();
  broker.handlers.add((message) => {
    if (!message.src || !message.payload) return;
    let link = links.get(message.src);
    if (!link) {
      if (message.type !== 'OFFER' && message.type !== 'CANDIDATE') return;
      if (links.size >= 32) return;
      let seat;
      link = new PeerLink(broker, message.src, config.ice, {
        onFrame: (frame) => seat.receive(frame),
        onClose: () => { links.delete(message.src); seat.close(); },
      });
      seat = room.connect(link);
      links.set(message.src, link);
    }
    link.handle(message).catch(() => link.close());
  });
  const pruning = setInterval(() => room.prune(), 10000);
  let seat;
  const close = () => {
    clearInterval(pruning);
    broker.close();
    for (const link of [...links.values()]) link.close();
  };
  // The player who hosts is a member like the others, without a network in between.
  seat = room.connect({ send: (frame) => onFrame(frame), close: () => { close(); onClose(); } });
  return { send: (frame) => seat.receive(frame), close: () => { seat.close(); close(); } };
}

async function joinPeer(config, code, { onFrame, onClose }) {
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
        onClose: () => { fail(new NetError('blocked')); if (link.opened) onClose(); },
      });
      broker.handlers.add((message) => {
        if (message.src !== PEER_PREFIX + code) return;
        if (message.type === 'EXPIRE') { if (!answered) fail(new NetError('not-found')); return; }
        if (message.type === 'ANSWER') answered = true;
        link.handle(message).catch(() => link.close());
      });
      link.call().catch(fail);
    }), 'timeout').catch((err) => {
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

async function joinServer(config, code, { onFrame, onClose }) {
  const url = new URL(config.url, location.href);
  url.protocol = url.protocol.replace('http', 'ws');
  if (code) url.searchParams.set('room', code);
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

// ---------------------------------------------------------------- session
// A seat in a room. Events: onWelcome({code, mac}), onMembers(list), onWifi(frame), onPing(ms),
// onHold(held): another player's emulator is stuck, wait for it / go on,
// onEnd(reason): the connection is over ('left' when leave() was called).
export class Session {
  constructor(events) {
    this.events = events;
  }

  async start({ code = null, name = '', game = null }) {
    const config = await loadConfig();
    let settle;
    const welcomed = new Promise((ok, fail) => { settle = { ok, fail }; });
    welcomed.catch(() => {});
    const hooks = {
      onFrame: (frame) => this.#frame(frame, settle),
      onClose: () => { settle.fail(new NetError('lost')); this.#end('lost'); },
    };
    this.transport = config.mode === 'server' ? await joinServer(config, code, hooks)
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
