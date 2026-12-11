// The Multiplayer section of the menu, and the link between a room (gaemboy3ds-net.js) and the
// emulator: frames from the game come from the worker, frames for it go into a ring buffer in the
// shared memory (layout: WebRing in src/network/room_member_web.cpp).
import { Session, loadConfig } from './gaemboy3ds-net.js?v=36';
import { lockstep } from './gaemboy3ds-lockstep.js?v=36';
import { T, cleanCode } from './gaemboy3ds-room.js?v=36';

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
  network: 'this browser does not say which network it is on',
  blocked: 'the other devices on this Wi-Fi cannot be reached',
  'not-found': 'the other devices on this Wi-Fi cannot be reached',
  nearby: 'the server does not see which network you are on',
};
// The console's name if the player gives none.
function deviceName() {
  const ua = navigator.userAgent;
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  const known = [[/iPhone/, 'iPhone'], [/Android/, 'Android'], [/Windows/, 'Windows PC'], [/Macintosh/, 'Mac']];
  return known.find(([pattern]) => pattern.test(ua))?.[1] || 'Player';
}
const NAME_LENGTH = 10; // of a console's name
const WIRELESS_OFF_MS = 15000; // games switch wireless off and on between their menus

// hooks: onJoined(), onLeft(), onName(name), notice(text, kind), log(line)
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

  const help = 'Works like on the console: choose local multiplayer in the game, and it finds players on the same ' +
    'Wi-Fi by itself. Everyone uses their own copy of the game.';
  el('mp-help').textContent = help;
  loadConfig().then((config) => {
    if (config.mode !== 'p2p') return;
    el('mp-help').textContent = `${help} Players connect directly to each other, so they can see each other's IP address.`;
  }).catch(() => {});
  try { el('mp-name').value = (localStorage.getItem('gb3ds-name') || '').slice(0, NAME_LENGTH); } catch { /* storage blocked */ }

  // Local play by itself: while the game uses wireless, this page is in the room of its network.
  let automatic = true;
  try { automatic = localStorage.getItem('gb3ds-local') !== 'off'; } catch { /* storage blocked */ }
  let wireless = false;
  let nearby = false; // the session is that room, not one with a code
  let nearbyProblem = '';
  let failures = 0;
  let tuneTimer = 0;
  const playerName = () => el('mp-name').value.trim() || deviceName();

  function tune(wait = 0) {
    clearTimeout(tuneTimer);
    tuneTimer = setTimeout(() => {
      if (session) {
        if (nearby && !(wireless && automatic)) session.leave();
      } else if (wireless && automatic && ring && !pending) enter(null, true);
    }, wait);
  }

  function renderLocal() {
    el('mp-auto').checked = automatic;
    const others = nearby ? members.filter((member) => member.key !== welcome?.key).map((member) => member.name) : [];
    el('local-status').textContent = !automatic ? 'Off: only room codes connect you.'
      : !wireless ? 'Ready. Starts when the game uses local multiplayer.'
        : session && !nearby ? 'You are in a room with a code.'
          : others.length ? `Connected to ${others.join(', ')}.`
            : welcome ? 'On. Waiting for players on this Wi-Fi.'
              : nearbyProblem ? `Not connected: ${nearbyProblem}. Trying again; a room code may work.` : 'Connecting…';
  }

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
    const inRoom = !!welcome && !nearby;
    const busy = !!session && !welcome && !nearby;
    el('mp-out').hidden = inRoom;
    el('mp-in').hidden = !inRoom;
    for (const id of ['mp-create', 'mp-join', 'mp-code']) el(id).disabled = !ring || busy;
    renderLocal();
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

  async function enter(code, local = false) {
    if (session && nearby && !local) session.leave(); // a room with a code goes first
    if (session || !ring) return;
    nearby = local;
    const current = new Session({
      onWelcome: (data) => {
        welcome = { ...data, key: data.mac.map((b) => b.toString(16).padStart(2, '0')).join('') };
        writeRing(new Uint8Array([JOINED, ...data.mac]));
        hooks.log(`[multiplayer] ${local ? 'local play' : `room ${data.code}`} as ${welcome.key}`);
        failures = 0;
        nearbyProblem = '';
        hooks.onJoined();
        watchStalls(true);
        render();
      },
      onMembers: (list) => {
        const before = members.length;
        members = list;
        if (before && list.length !== before && !local) {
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
        const alone = members.length < 2;
        watchStalls(false);
        session = null;
        nearby = false;
        welcome = null;
        members = [];
        stats.ping = null;
        if (wasIn) {
          writeRing(new Uint8Array([LEFT]));
          hooks.onLeft();
          if (reason !== 'left' && !(local && alone)) hooks.notice(REASONS[reason] || reason, 'bad');
        }
        hooks.log(`[multiplayer] out of the room: ${reason}`);
        if (local) render(); else render(reason === 'left' ? '' : REASONS[reason] || reason, reason !== 'left');
        tune(1000 + Math.random() * 1500); // not all at once when the one who ran the room is gone
      },
    });
    session = current;
    render(local ? '' : code ? 'Connecting to the room…' : 'Creating the room…');
    try {
      await current.start({ code, nearby: local, name: playerName(), game });
    } catch (err) {
      const reason = err.reason || String(err.message || err);
      hooks.log(`[multiplayer] failed: ${reason}`);
      if (session !== current && local) return; // left meanwhile
      if (session === current) { session = null; nearby = false; }
      if (local) {
        nearbyProblem = NEARBY_REASONS[reason] || REASONS[reason]?.replace(/\.$/, '') || reason;
        if (failures++ === 1) hooks.notice(`Local play: ${nearbyProblem}.`, 'bad');
        render();
        tune(Math.min(30000, 3000 * failures) + Math.random() * 2000);
        return;
      }
      render(REASONS[reason] || reason, true);
      if (pending) hooks.notice(REASONS[reason] || reason, 'bad');
    } finally {
      if (!local) pending = null;
    }
    if (!session) tune(1000);
  }

  el('mp-auto').onchange = () => {
    automatic = el('mp-auto').checked;
    try { localStorage.setItem('gb3ds-local', automatic ? 'on' : 'off'); } catch { /* storage blocked */ }
    render();
    tune();
  };
  el('mp-name').addEventListener('change', () => {
    try { localStorage.setItem('gb3ds-name', el('mp-name').value.trim()); } catch { /* storage blocked */ }
    hooks.onName(playerName());
  });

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
  addEventListener('pagehide', () => session?.leave());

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
    get local() { return { wireless, joined: nearby && !!welcome, problem: nearbyProblem }; },
    get name() { return playerName(); },
    create: () => enter(null),
    join: enter,
    leave: () => session?.leave(),
    // The emulator's memory is ready and the game is running.
    attach(memory, address, loopStats) {
      ring = { memory, address };
      loop = loopStats;
      wireless = false; // until the game says so
      render();
      if (pending) enter(pending);
    },
    // A frame the emulated console sent.
    fromEmulator(frame) {
      if (frame[0] === T.GAME) game = frame;
      if (frame[0] === T.WIRELESS) {
        if (wireless === (frame[1] === 1)) return;
        wireless = frame[1] === 1;
        hooks.log(`[multiplayer] wireless ${wireless ? 'on' : 'off'}`);
        failures = 0;
        render();
        tune(wireless ? 0 : WIRELESS_OFF_MS);
        return;
      }
      if (!welcome) return;
      stats.out++;
      session.send(frame);
    },
  };
}
