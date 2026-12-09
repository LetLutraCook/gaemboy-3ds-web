// Minimal Chrome DevTools Protocol driver for a test Edge instance (started with --remote-debugging-port).
//   node edge-cdp.mjs <port> <url-substring> <js-file>
// Finds the page whose URL contains <url-substring>, evaluates the JS file's contents there
// (top-level await allowed, wrapped in an async IIFE) and prints the JSON result.
import { readFileSync } from 'node:fs';

const [port, match, jsFile] = process.argv.slice(2);
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = targets.find((t) => t.type === 'page' && t.url.includes(match));
if (!page) { console.error('no page matching', match, targets.map((t) => t.url)); process.exit(2); }

// Never hang a test run (a screenshot or evaluate can stall while the page is reloading).
const HARD_TIMEOUT = setTimeout(() => { console.error('timeout'); process.exit(4); }, Number(process.env.CDP_TIMEOUT_MS || 240000));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
let nextId = 1;
const pending = new Map();
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
};
const send = (method, params = {}) => new Promise((ok) => {
  const id = nextId++;
  pending.set(id, ok);
  ws.send(JSON.stringify({ id, method, params }));
});

const body = readFileSync(jsFile, 'utf8');
const res = await send('Runtime.evaluate', {
  expression: `(async () => { ${body} })()`,
  awaitPromise: true, returnByValue: true, userGesture: true,
});
if (res.result?.exceptionDetails) {
  console.log(JSON.stringify({ error: res.result.exceptionDetails.exception?.description ?? res.result.exceptionDetails.text }));
} else {
  console.log(JSON.stringify(res.result?.result?.value ?? res, null, 1));
}
ws.close();
process.exit(0);
