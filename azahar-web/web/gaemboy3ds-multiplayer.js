// The Multiplayer section of the menu, and the link between a room (gaemboy3ds-net.js) and the
// emulator: frames from the game come from the worker, frames for it go into a ring buffer in the
// shared memory (layout: WebRing in src/network/room_member_web.cpp).
import { Nearby, Session, loadConfig } from './gaemboy3ds-net.js?v=35';
import { lockstep } from './gaemboy3ds-lockstep.js?v=35';
import { T, cleanCode } from './gaemboy3ds-room.js?v=35';

const JOINED = 10;
const LEFT = 11;
const STALL_MS = 150; // one emulated frame taking longer than this counts as a stall
const MAX_HOLD_MS = 30000;
const STEP_FRESH_MS = 250; // without the other player's packets for this long, stop waiting for them
const REASONS = {
  'not-found': 'Room not found: check the code, and that the player who created it is still connected.',
  blocked: 'These two networks do not allow a direct connection. Try another Wi-Fi network (not mobile data or a VPN).',
  broker: 'The service that introduces players is not responding. Try again shortly.',
  server: 'The multiplayer server is not responding.',
  webrtc: 'This browser does not support direct connections (WebRTC).',
  full: 'The room is full.',
  version: 'The players have different versions: both reload the page.',
  lost: 'Connection to the room lost.',
  busy: 'The server has too many open rooms. Try again later.',
  timeout: 'The room is not responding.',
  flood: 'Connection closed: too much data.',
  config: 'Multiplayer is not set up on this site.',
};
const NEARBY_REASONS = {
  network: 'This browser does not say which network it is on. Use a room code instead.',
  blocked: 'The other devices here cannot be reached. Use a room code instead.',
  'not-found': 'The other devices here cannot be reached. Use a room code instead.',
  server: 'Nearby players are not available right now. Use a room code instead.',
};
// Shown to nearby players who were not given a name.
function deviceName() {
  const ua = navigator.userAgent;
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  const known = [[/iPhone/, 'iPhone'], [/Android/, 'Android'], [/Windows/, 'Windows PC'], [/Macintosh/, 'Mac']];
  return known.find(([pattern]) => pattern.test(ua))?.[1] || 'Player';
}
const ASK_MS = 60000; // an unanswered "may I join you?" ends

// hooks: onJoined(), onLeft(), notice(text, kind), log(line)
export function createMultiplayer(root, hooks) {
  const el = (id) => root.querySelector(`#${id}`);
  let ring = null; // { memory, address }
  let session = null;
  let game = null; // last GAME frame from the emulator
  let welcome = null;
  let members = [];
  let pending = null; // room to join once the game runs
  // Shared with the worker's frame loop: [5] = 1 makes it wait, [6] is odd while a frame runs,
  // [7] = the other player's last step in a lockstep game (gaemboy3ds-lockstep.js), 0 = don't wait.
  let loop = null;
  let heldSince = 0;
  let stallTimer = 0;
  let stepAt = 0;
  const stats = { in: 0, out: 0, dropped: 0, holds: 0, ping: null };

  const help = 'Works like local play between consoles: find each other here, then use the game\'s own local multiplayer ' +
    'mode. Everyone uses their own copy of the game.';
  el('mp-help').textContent = help;
  loadConfig().then((config) => {
    if (config.mode !== 'p2p') return;
    el('mp-help').textContent = `${help} Players connect directly to each other, so they can see each other's IP address.`;
  }).catch(() => {});
  try { el('mp-name').value = localStorage.getItem('gb3ds-name') || ''; } catch { /* storage blocked */ }

  function writeRing(frame) {
    if (!ring) return false;
    const words = new Int32Array(ring.memory.buffer, ring.address, 3);
    const size = words[2] >>> 0;
    const write = Atomics.load(words, 0) >>> 0;
    const read = Atomics.load(words, 1) >>> 0;
    const total = 4 + ((frame.length + 3) & ~3);
    if (size - ((write - read) >>> 0) < total) { stats.dropped++; return false; }
    const data = new Uint8Array(ring.memory.buffer, ring.address + 12, size);
    const at = write % size; // always a multiple of 4
    new DataView(ring.memory.buffer, ring.address + 12, size).setUint32(at, frame.length, true);
    const start = (at + 4) % size;
    const first = Math.min(frame.length, size - start);
    data.set(frame.subarray(0, first), start);
    if (first < frame.length) data.set(frame.subarray(first), 0);
    Atomics.store(words, 0, (write + total) | 0);
    return true;
  }

  function hold(held) {
    if (!loop || held === !!heldSince) return;
    heldSince = held ? performance.now() : 0;
    Atomics.store(loop, 5, held ? 1 : 0);
    Atomics.notify(loop, 5);
    stats.holds += held ? 1 : 0;
  }

  function setStep(step) {
    if (!loop || Atomics.exchange(loop, 7, step) === step) return;
    Atomics.notify(loop, 7);
  }

  // While in a room: tell the others when this emulator is stuck, so that they wait for it.
  function watchStalls(on) {
    clearInterval(stallTimer);
    hold(false);
    setStep(0);
    if (!on || !loop) return;
    let seen = -1;
    let since = 0;
    let stalled = false;
    let told = false;
    const report = (value) => { stalled = value; session?.send(new Uint8Array([T.STALL, value ? 1 : 0])); };
    stallTimer = setInterval(() => {
      const now = performance.now();
      if (now - stepAt > STEP_FRESH_MS) setStep(0);
      const step = Atomics.load(loop, 6);
      if (step !== seen) { seen = step; since = now; }
      const stuck = (step & 1) === 1 && now - since > STALL_MS;
      if (stuck !== stalled) report(stuck);
      if (!heldSince) { told = false; return; }
      if (!told && now - heldSince > 1000) {
        told = true;
        hooks.notice('Waiting for the other player…');
      }
      if (now - heldSince > MAX_HOLD_MS) hold(false);
    }, 30);
  }

  function render(message = '', bad = false) {
    const inRoom = !!welcome;
    const busy = !!session && !inRoom;
    el('mp-out').hidden = inRoom;
    el('mp-in').hidden = !inRoom;
    for (const id of ['mp-nearby', 'mp-create', 'mp-join', 'mp-name', 'mp-code']) el(id).disabled = !ring || busy;
    renderNearby();
    el('mp-status').textContent = message;
    el('mp-status').className = bad ? 'bad' : '';
    if (!inRoom) return;
    el('mp-room').textContent = welcome.code;
    el('mp-ping').textContent = stats.ping == null ? '' : `${Math.round(stats.ping)} ms`;
    el('mp-members').replaceChildren(...members.map((member) => {
      const item = document.createElement('li');
      const you = member.key === welcome.key ? ' (you)' : '';
      item.textContent = `${member.name}${you}${member.game?.name ? ` · ${member.game.name}` : ''}`;
      return item;
    }));
  }

  // ---- nearby players: each is asked before anyone joins; the room code goes only to who was accepted
  const ask = el('nearby-ask');
  const menu = root.closest('dialog');
  let nearby = null;
  let nearbyState = '';
  let neighbours = [];
  let me = null; // own id in the lobby
  let asking = null; // { id, name, timer }: this player asked to join
  const askers = []; // ids waiting for this player's answer
  const neighbour = (id) => neighbours.find((player) => player.id === id);
  const gameName = () => (game ? new TextDecoder().decode(game.subarray(9, 265)).replace(/\0+$/, '') : '');

  function describeSelf() {
    nearby?.describe({ name: el('mp-name').value.trim() || deviceName(), game: gameName(), players: welcome ? members.length : 0 });
  }

  function renderNearby() {
    describeSelf();
    const on = !!nearby;
    el('mp-nearby').textContent = on ? 'Stop looking' : 'Play nearby';
    el('mp-nearby').classList.toggle('alt', on);
    el('mp-nearby').setAttribute('aria-pressed', on);
    el('nearby').hidden = !on;
    if (on) {
      el('nearby-status').textContent = asking ? `Waiting for ${asking.name} to accept…`
        : nearbyState === 'searching' || !nearbyState ? 'Connecting…'
          : nearbyState !== 'on' ? NEARBY_REASONS[nearbyState] || REASONS[nearbyState] || nearbyState
            : neighbours.length ? 'On your network:' : 'Looking for players on your Wi-Fi. They also need to tap “Play nearby”.';
      el('nearby-list').replaceChildren(...neighbours.map((player) => {
        const item = document.createElement('li');
        const text = document.createElement('span');
        const detail = document.createElement('small');
        detail.textContent = [player.game, player.players > 1 ? `${player.players} playing` : ''].filter(Boolean).join(' · ');
        text.append(player.name, detail);
        const button = document.createElement('button');
        button.type = 'button';
        const mine = asking?.id === player.id;
        button.textContent = mine ? 'Cancel' : 'Play';
        button.className = mine ? 'alt' : '';
        button.disabled = !mine && (!!asking || !!session);
        button.onclick = () => (mine ? stopAsking(true) : askToJoin(player));
        item.append(text, button);
        return item;
      }));
    }
    const who = neighbour(askers[0]);
    ask.hidden = !who;
    if (who) {
      el2('nearby-who').textContent = `${who.name} wants to play with you`;
      // A modal menu blocks everything outside it.
      const home = menu?.open ? menu : document.body;
      if (ask.parentElement !== home) home.append(ask);
    }
  }
  const el2 = (id) => ask.querySelector(`#${id}`); // the prompt may be outside the menu

  function askToJoin(player) {
    if (asking || session || !nearby) return;
    if (askers.includes(player.id)) { reply(player.id, true); return; } // both asked
    asking = { id: player.id, name: player.name, timer: setTimeout(() => {
      stopAsking(true);
      render(`${player.name} did not answer.`, true);
    }, ASK_MS) };
    nearby.ask(player.id);
    render();
  }

  function stopAsking(tell) {
    if (!asking) return;
    clearTimeout(asking.timer);
    if (tell) nearby?.cancel(asking.id);
    asking = null;
    render();
  }

  async function reply(id, yes) {
    const at = askers.indexOf(id);
    if (at >= 0) askers.splice(at, 1);
    renderNearby();
    if (!yes) { nearby?.answer(id, null); return; }
    stopAsking(true);
    if (!welcome) await enter(null);
    nearby?.answer(id, welcome?.code || null);
  }

  function stopNearby() {
    stopAsking(true);
    for (const id of askers.splice(0)) nearby?.answer(id, null);
    nearby?.stop();
    nearby = null;
    neighbours = [];
    nearbyState = '';
    render();
  }

  function startNearby() {
    if (nearby || !ring) return;
    try { localStorage.setItem('gb3ds-name', el('mp-name').value.trim()); } catch { /* storage blocked */ }
    const current = new Nearby({
      onState: (state) => {
        if (nearby !== current) return;
        if (state !== nearbyState) hooks.log(`[multiplayer] nearby: ${state}`);
        // A failed attempt keeps its explanation while the next one runs.
        if (state !== 'searching' || !nearbyState || nearbyState === 'on') nearbyState = state;
        renderNearby();
      },
      onList: (players, you) => {
        if (nearby !== current) return;
        neighbours = players;
        me = you;
        for (let i = askers.length - 1; i >= 0; i--) if (!neighbour(askers[i])) askers.splice(i, 1);
        if (asking && !neighbour(asking.id)) {
          const { name } = asking;
          stopAsking(false);
          render(`${name} is no longer there.`, true);
        }
        renderNearby();
      },
      onAsk: (id) => {
        if (nearby !== current || askers.includes(id)) return;
        askers.push(id);
        if (asking?.id === id) { // both asked at the same moment: one of them creates the room
          if (me < id) { reply(id, true); return; }
          askers.pop();
        }
        renderNearby();
      },
      onCancel: (id) => {
        const at = askers.indexOf(id);
        if (at >= 0) askers.splice(at, 1);
        renderNearby();
      },
      onAnswer: (id, code) => {
        if (asking?.id !== id) return;
        const { name } = asking;
        stopAsking(false);
        if (code) enter(cleanCode(code));
        else render(`${name} cannot play right now.`, true);
      },
    });
    nearby = current;
    describeSelf();
    current.start();
    render();
  }
  el('mp-nearby').onclick = () => (nearby ? stopNearby() : startNearby());
  el('nearby-yes').onclick = () => reply(askers[0], true);
  el('nearby-no').onclick = () => reply(askers[0], false);
  menu?.addEventListener('close', renderNearby);
  el('mp-name').addEventListener('change', describeSelf);

  async function enter(code) {
    if (session || !ring) return;
    const name = el('mp-name').value.trim();
    try { localStorage.setItem('gb3ds-name', name); } catch { /* storage blocked */ }
    const current = new Session({
      onWelcome: (data) => {
        welcome = { ...data, key: data.mac.map((b) => b.toString(16).padStart(2, '0')).join('') };
        writeRing(new Uint8Array([JOINED, ...data.mac]));
        hooks.log(`[multiplayer] room ${data.code} as ${welcome.key}`);
        hooks.onJoined();
        watchStalls(true);
        render();
      },
      onMembers: (list) => {
        const before = members.length;
        members = list;
        if (before && list.length !== before) {
          hooks.notice(list.length > before ? 'A player joined the room.'
            : 'A player left the room.');
        }
        render();
      },
      onWifi: (frame) => {
        stats.in++;
        writeRing(frame); // before the step: the worker runs as soon as it changes
        const step = lockstep(frame);
        if (step) { stepAt = performance.now(); setStep(step); }
      },
      onHold: hold,
      onPing: (ms) => { stats.ping = stats.ping == null ? ms : stats.ping * 0.7 + ms * 0.3; render(); },
      onEnd: (reason) => {
        if (session !== current) return;
        const wasIn = !!welcome;
        watchStalls(false);
        session = null;
        welcome = null;
        members = [];
        stats.ping = null;
        if (wasIn) {
          writeRing(new Uint8Array([LEFT]));
          hooks.onLeft();
          if (reason !== 'left') hooks.notice(REASONS[reason] || reason, 'bad');
        }
        hooks.log(`[multiplayer] out of the room: ${reason}`);
        render(reason === 'left' ? '' : REASONS[reason] || reason, reason !== 'left');
      },
    });
    session = current;
    render(code ? 'Connecting to the room…' : 'Creating the room…');
    try {
      await current.start({ code, name, game });
    } catch (err) {
      if (session === current) session = null;
      const reason = err.reason || String(err.message || err);
      hooks.log(`[multiplayer] failed: ${reason}`);
      render(REASONS[reason] || reason, true);
      if (pending) hooks.notice(REASONS[reason] || reason, 'bad');
    } finally {
      pending = null;
    }
  }

  el('mp-create').onclick = () => enter(null);
  const join = () => {
    const code = cleanCode(el('mp-code').value);
    if (code.length < 4) { render('Type the room code.', true); return; }
    enter(code);
  };
  el('mp-join').onclick = join;
  el('mp-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); join(); } });
  el('mp-leave').onclick = () => session?.leave();
  el('mp-copy').onclick = async () => {
    const link = `${location.origin}${location.pathname}?room=${welcome.code}`;
    try {
      await navigator.clipboard.writeText(link);
      render('Link copied.');
    } catch {
      render(link);
    }
  };
  addEventListener('pagehide', () => { nearby?.stop(); session?.leave(); });

  const invited = cleanCode(new URLSearchParams(location.search).get('room'));
  if (invited) {
    pending = invited;
    el('mp-code').value = invited;
    hooks.notice(`Invited to room ${invited}: choose the game to join.`);
  }
  render();

  return {
    stats,
    get active() { return !!welcome; },
    get members() { return members; },
    get code() { return welcome?.code; },
    get held() { return !!heldSince; },
    get neighbours() { return neighbours; },
    refresh: renderNearby, // the menu opened: the prompt must be inside it
    create: () => enter(null),
    join: enter,
    leave: () => session?.leave(),
    // The emulator's memory is ready and the game is running.
    attach(memory, address, loopStats) {
      ring = { memory, address };
      loop = loopStats;
      render();
      if (pending) enter(pending);
    },
    // A frame the emulated console sent.
    fromEmulator(frame) {
      if (frame[0] === T.GAME) { game = frame; describeSelf(); }
      if (!welcome) return;
      stats.out++;
      session.send(frame);
    },
  };
}
