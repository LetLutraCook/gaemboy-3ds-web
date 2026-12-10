// The Multiplayer section of the menu, and the link between a room (gaemboy3ds-net.js) and the
// emulator: frames from the game come from the worker, frames for it go into a ring buffer in the
// shared memory (layout: WebRing in src/network/room_member_web.cpp).
import { Session, loadConfig } from './gaemboy3ds-net.js?v=31';
import { lockstep } from './gaemboy3ds-lockstep.js?v=31';
import { T, cleanCode } from './gaemboy3ds-room.js?v=31';

const JOINED = 10;
const LEFT = 11;
const STALL_MS = 150; // one emulated frame taking longer than this counts as a stall
const MAX_HOLD_MS = 30000;
const STEP_FRESH_MS = 250; // without the other player's packets for this long, stop waiting for them
const italian = navigator.language?.toLowerCase().startsWith('it');
const text = (it, en) => (italian ? it : en);
const REASONS = {
  'not-found': text('Stanza non trovata: controlla il codice e che chi l\'ha creata sia ancora collegato.',
    'Room not found: check the code, and that the player who created it is still connected.'),
  blocked: text('Le due reti non permettono un collegamento diretto. Prova un\'altra rete Wi-Fi (non dati mobili o VPN).',
    'These two networks do not allow a direct connection. Try another Wi-Fi network (not mobile data or a VPN).'),
  broker: text('Il servizio che mette in contatto i giocatori non risponde. Riprova tra poco.',
    'The service that introduces players is not responding. Try again shortly.'),
  server: text('Il server multigiocatore non risponde.', 'The multiplayer server is not responding.'),
  webrtc: text('Questo browser non supporta i collegamenti diretti (WebRTC).', 'This browser does not support direct connections (WebRTC).'),
  full: text('La stanza è piena.', 'The room is full.'),
  version: text('I giocatori usano versioni diverse: ricaricate entrambi la pagina.', 'The players have different versions: both reload the page.'),
  lost: text('Collegamento alla stanza perso.', 'Connection to the room lost.'),
  busy: text('Il server ha troppe stanze aperte. Riprova più tardi.', 'The server has too many open rooms. Try again later.'),
  timeout: text('La stanza non risponde.', 'The room is not responding.'),
  flood: text('Collegamento chiuso: troppi dati.', 'Connection closed: too much data.'),
  config: text('Multigiocatore non configurato su questo sito.', 'Multiplayer is not set up on this site.'),
};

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

  el('mp-title').textContent = text('Multigiocatore', 'Multiplayer');
  el('mp-name-label').textContent = text('Il tuo nome', 'Your name');
  el('mp-create').textContent = text('Crea stanza', 'Create room');
  el('mp-code-label').textContent = text('Codice stanza', 'Room code');
  el('mp-join').textContent = text('Entra', 'Join');
  el('mp-copy').textContent = text('Copia link d\'invito', 'Copy invite link');
  el('mp-leave').textContent = text('Esci dalla stanza', 'Leave room');
  const help = text('Come il gioco locale tra due console: entrate nella stessa stanza, poi usate la modalità ' +
    'multigiocatore locale del gioco. Ognuno usa la propria copia del gioco.',
  'Works like local play between consoles: join the same room, then use the game\'s own local multiplayer ' +
    'mode. Everyone uses their own copy of the game.');
  el('mp-help').textContent = help;
  loadConfig().then((config) => {
    if (config.mode !== 'p2p') return;
    el('mp-help').textContent = `${help} ${text('I giocatori si collegano direttamente: i loro indirizzi IP sono visibili tra loro.',
      'Players connect directly to each other, so they can see each other\'s IP address.')}`;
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
        hooks.notice(text('In attesa dell\'altro giocatore…', 'Waiting for the other player…'));
      }
      if (now - heldSince > MAX_HOLD_MS) hold(false);
    }, 30);
  }

  function render(message = '', bad = false) {
    const inRoom = !!welcome;
    const busy = !!session && !inRoom;
    el('mp-out').hidden = inRoom;
    el('mp-in').hidden = !inRoom;
    for (const id of ['mp-create', 'mp-join', 'mp-name', 'mp-code']) el(id).disabled = !ring || busy;
    el('mp-status').textContent = message;
    el('mp-status').className = bad ? 'bad' : '';
    if (!inRoom) return;
    el('mp-room').textContent = welcome.code;
    el('mp-ping').textContent = stats.ping == null ? '' : `${Math.round(stats.ping)} ms`;
    el('mp-members').replaceChildren(...members.map((member) => {
      const item = document.createElement('li');
      const you = member.key === welcome.key ? ` (${text('tu', 'you')})` : '';
      item.textContent = `${member.name}${you}${member.game?.name ? ` · ${member.game.name}` : ''}`;
      return item;
    }));
  }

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
          hooks.notice(list.length > before ? text('Un giocatore è entrato nella stanza.', 'A player joined the room.')
            : text('Un giocatore ha lasciato la stanza.', 'A player left the room.'));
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
    render(code ? text('Collegamento alla stanza…', 'Connecting to the room…') : text('Creazione della stanza…', 'Creating the room…'));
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
    if (code.length < 4) { render(text('Scrivi il codice della stanza.', 'Type the room code.'), true); return; }
    enter(code);
  };
  el('mp-join').onclick = join;
  el('mp-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); join(); } });
  el('mp-leave').onclick = () => session?.leave();
  el('mp-copy').onclick = async () => {
    const link = `${location.origin}${location.pathname}?room=${welcome.code}`;
    try {
      await navigator.clipboard.writeText(link);
      render(text('Link copiato.', 'Link copied.'));
    } catch {
      render(link);
    }
  };
  addEventListener('pagehide', () => session?.leave());

  const invited = cleanCode(new URLSearchParams(location.search).get('room'));
  if (invited) {
    pending = invited;
    el('mp-code').value = invited;
    hooks.notice(text(`Invito alla stanza ${invited}: scegli il gioco per entrare.`, `Invited to room ${invited}: choose the game to join.`));
  }
  render();

  return {
    stats,
    get active() { return !!welcome; },
    get members() { return members; },
    get code() { return welcome?.code; },
    get held() { return !!heldSince; },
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
      if (frame[0] === T.GAME) game = frame;
      if (!welcome) return;
      stats.out++;
      session.send(frame);
    },
  };
}
