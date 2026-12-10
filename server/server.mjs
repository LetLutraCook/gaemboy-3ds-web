// Serves the emulator (azahar-web/dist) and runs its multiplayer rooms over WebSocket.
//   npm install && node server.mjs [site folder]
// Environment: PORT (8080), HOST (127.0.0.1; use 0.0.0.0 in a container), ORIGINS (comma-separated
// page origins allowed to use the rooms; default: only pages served under the same host name),
// MAX_ROOMS (500), TRUST_PROXY=1 to take the players' addresses from X-Forwarded-For (connection limit,
// and "Play nearby", which lists players on the same network to each other), or ADDRESS_HEADER=x-real-ip to
// take them from that header instead, when several proxies follow each other. The proxy must set it itself.
// Browsers need HTTPS for this page: put it behind a reverse proxy that has the certificate.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { WebSocketServer } from 'ws';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.resolve(process.argv[2] || path.join(HERE, '../azahar-web/dist'));
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '127.0.0.1';
const ORIGINS = (process.env.ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
const MAX_ROOMS = Number(process.env.MAX_ROOMS || 500);
const ADDRESS_HEADER = (process.env.ADDRESS_HEADER || (process.env.TRUST_PROXY === '1' ? 'x-forwarded-for' : '')).toLowerCase();
const MAX_PER_ADDRESS = 20;
const MAX_BUFFERED = 1024 * 1024; // a member this far behind is disconnected
const CONFIG = JSON.stringify({ mode: 'server', url: 'multiplayer' });

// The room logic is the same file the pages use.
const roomFile = path.join(SITE, 'gaemboy3ds-room.js');
if (!existsSync(roomFile)) {
  console.error(`no emulator build in ${SITE}`);
  process.exit(1);
}
const { Lobby, MAX_FRAME, MAX_LOBBY_MESSAGE, Room, T, cleanCode, encode, isPrivateAddress, networkOf, randomCode } = await import(pathToFileURL(roomFile));

// ---------------------------------------------------------------- files
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml',
};
const HEADERS = { // needed by the emulator's threads
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
};
const zipped = new Map(); // file -> { stamp, body }
function zip(file, stamp) {
  const known = zipped.get(file);
  if (known?.stamp === stamp) return known.body;
  const body = gzipSync(readFileSync(file), { level: 6 });
  zipped.set(file, { stamp, body });
  return body;
}

const server = createServer((request, response) => {
  const finish = (status, headers = {}, body = '') => {
    response.writeHead(status, { ...HEADERS, ...headers });
    response.end(request.method === 'HEAD' ? undefined : body);
  };
  if (request.method !== 'GET' && request.method !== 'HEAD') return finish(405);
  let name;
  try {
    name = decodeURIComponent(new URL(request.url, 'http://x').pathname);
  } catch {
    return finish(400);
  }
  if (name.includes('\0')) return finish(400);
  if (name === '/health') return finish(200, { 'Content-Type': 'text/plain' }, `ok ${rooms.size} rooms\n`);
  // Tells the page to use the rooms of this server.
  if (name === '/multiplayer.json') return finish(200, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-cache' }, CONFIG);
  let file = path.join(SITE, name);
  const relative = path.relative(SITE, file);
  if (relative.startsWith('..') || path.isAbsolute(relative) || relative.split(path.sep).some((part) => part.startsWith('.'))) {
    return finish(404);
  }
  let info = statSync(file, { throwIfNoEntry: false });
  if (info?.isDirectory()) { file = path.join(file, 'index.html'); info = statSync(file, { throwIfNoEntry: false }); }
  if (!info?.isFile()) return finish(404, { 'Content-Type': 'text/plain' }, 'not found\n');
  const extension = path.extname(file);
  const etag = `"${info.size.toString(36)}-${Math.round(info.mtimeMs).toString(36)}"`;
  const headers = { 'Content-Type': TYPES[extension] || 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: etag, Vary: 'Accept-Encoding' };
  if (request.headers['if-none-match'] === etag) return finish(304, headers);
  if (['.html', '.js', '.css', '.wasm', '.json'].includes(extension) && /\bgzip\b/.test(request.headers['accept-encoding'] || '')) {
    const body = zip(file, etag);
    return finish(200, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': body.length }, body);
  }
  response.writeHead(200, { ...HEADERS, ...headers, 'Content-Length': info.size });
  if (request.method === 'HEAD') return response.end();
  createReadStream(file).on('error', () => response.destroy()).pipe(response);
});

// ---------------------------------------------------------------- rooms
const rooms = new Map();
const addresses = new Map(); // connections per client address
const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME, perMessageDeflate: false });

function newRoom() {
  let code;
  do { code = randomCode(); } while (rooms.has(code));
  const room = new Room(code, { onEmpty: () => rooms.delete(code) });
  rooms.set(code, room);
  return room;
}

function allowed(request) {
  const { origin, host } = request.headers;
  if (!origin) return false; // browsers always send it
  if (ORIGINS.length) return ORIGINS.includes(origin);
  try { return new URL(origin).host === host; } catch { return false; }
}

server.on('upgrade', (request, socket, head) => {
  socket.on('error', () => {});
  let url;
  try { url = new URL(request.url, 'http://x'); } catch { socket.destroy(); return; }
  const address = (ADDRESS_HEADER && request.headers[ADDRESS_HEADER]?.split(',').at(-1).trim())
    || request.socket.remoteAddress;
  const nearby = url.pathname === '/nearby';
  if ((url.pathname !== '/multiplayer' && !nearby) || !allowed(request) || (addresses.get(address) || 0) >= MAX_PER_ADDRESS) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    return;
  }
  sockets.handleUpgrade(request, socket, head, (ws) => {
    addresses.set(address, (addresses.get(address) || 0) + 1);
    ws.on('close', () => {
      const left = addresses.get(address) - 1;
      if (left) addresses.set(address, left); else addresses.delete(address);
    });
    ws.on('error', () => ws.terminate());
    if (nearby) meet(ws, address, request);
    else join(ws, cleanCode(url.searchParams.get('room')));
  });
});

function join(ws, code) {
  ws._socket.setNoDelay(true);
  const refuse = (reason) => { ws.send(encode(T.ERROR, { reason })); ws.close(); };
  let room = rooms.get(code);
  if (code && !room) return refuse('not-found');
  if (!room && rooms.size >= MAX_ROOMS) return refuse('busy');
  room ??= newRoom();
  const seat = room.connect({
    send(frame) {
      if (ws.readyState !== ws.OPEN) return;
      if (ws.bufferedAmount > MAX_BUFFERED) { ws.terminate(); return; }
      ws.send(frame);
    },
    close: () => ws.close(),
  });
  // A connection that never introduces itself must not keep a seat or an empty room.
  const introduction = setTimeout(() => { if (!seat.member.key) ws.close(); }, 10000);
  ws.on('message', (data, binary) => {
    // Everyone left between this player's connection and introduction.
    if (!seat.member.key && rooms.get(room.code) !== room) { refuse('not-found'); return; }
    if (binary) seat.receive(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  });
  ws.on('close', () => {
    clearTimeout(introduction);
    seat.close();
    if (!room.members.size && rooms.get(room.code) === room) rooms.delete(room.code);
  });
}

// Play nearby: one lobby per network. Players with private addresses are on the server's own network.
const lobbies = new Map();
function meet(ws, address, request) {
  // Behind a proxy whose addresses are not trusted everybody would look like one network.
  const hidden = !request.headers[ADDRESS_HEADER] && request.headers['x-forwarded-for'];
  const network = hidden ? null : isPrivateAddress(address) ? 'local' : networkOf(address);
  if (!network) { ws.close(); return; }
  if (!lobbies.has(network)) lobbies.set(network, new Lobby({ onEmpty: () => lobbies.delete(network) }));
  const seat = lobbies.get(network).connect({
    send(message) {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
    },
    close: () => ws.close(),
  });
  ws.on('message', (data, binary) => {
    if (binary || data.length > MAX_LOBBY_MESSAGE) { ws.close(); return; }
    let message;
    try { message = JSON.parse(data); } catch { return; }
    seat.receive(message);
  });
  ws.on('close', () => seat.close());
}

setInterval(() => { for (const lobby of [...lobbies.values()]) lobby.prune(); }, 5000).unref();
setInterval(() => { for (const room of [...rooms.values()]) room.prune(); }, 10000).unref();
server.listen(PORT, HOST, () => console.log(`emulator and multiplayer rooms on http://${HOST}:${server.address().port}/ (site: ${SITE})`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));
