// Screenshot of the test Edge page whose URL contains <url-substring>.
//   node edge-shot.mjs <port> <url-substring> <out.png>
import { writeFileSync } from 'node:fs';

const [port, match, out] = process.argv.slice(2);
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = targets.find((t) => t.type === 'page' && t.url.includes(match));
if (!page) { console.error('no page matching', match); process.exit(2); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id === 1) {
    writeFileSync(out, Buffer.from(msg.result.data, 'base64'));
    console.log('saved', out);
    ws.close();
    process.exit(0);
  }
};
ws.send(JSON.stringify({ id: 1, method: 'Page.captureScreenshot', params: { format: 'png' } }));
