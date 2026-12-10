// Stands in for the server's HTTPS reverse proxy, to test a deployment before its address is public.
//   node edge-standin.mjs <cert> <key> <target port> <listen port>=<player address> ...
import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
const [cert, key, target, ...ports] = process.argv.slice(2);
for (const pair of ports) {
  const [port, address] = pair.split('=');
  const options = (req) => ({ host: '127.0.0.1', port: target, method: req.method, path: req.url,
    headers: { ...req.headers, 'x-forwarded-for': address, 'x-forwarded-proto': 'https', 'x-forwarded-host': req.headers.host } });
  const server = https.createServer({ cert: readFileSync(cert), key: readFileSync(key) }, (req, res) => {
    const up = http.request(options(req), (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', (e) => { console.log(e.message); res.destroy(); });
    req.pipe(up);
  });
  server.on('upgrade', (req, socket, head) => {
    const up = http.request(options(req));
    up.on('upgrade', (r, s, h) => {
      socket.write(`HTTP/1.1 101 Switching Protocols\r\n${Object.entries(r.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
      if (h.length) socket.write(h);
      if (head.length) s.write(head);
      s.setNoDelay(true); socket.setNoDelay(true);
      s.pipe(socket).pipe(s);
      s.on('error', () => socket.destroy()); socket.on('error', () => s.destroy());
    });
    up.on('response', (r) => { console.log('upgrade refused', r.statusCode, req.url); socket.destroy(); });
    up.on('error', () => socket.destroy());
    up.end();
  });
  server.listen(port, '127.0.0.1');
}
