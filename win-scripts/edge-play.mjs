// Plays a scripted key sequence in the test Edge tab whose URL contains <url-substring>, then samples
// the GAEMBOY stats panel and optionally saves a screenshot.
//   node edge-play.mjs <port> <url-substring> "<steps>" [sampleSeconds=0] [shot.png]
// steps: space-separated items. KEY or KEY*ms (hold), "wait:ms". KEY is a KeyboardEvent.code,
// e.g. "KeyX KeyX wait:2000 ArrowRight*3000 KeyX".
import { writeFileSync } from 'node:fs';

const [port, match, stepsArg = '', secs = '0', shot] = process.argv.slice(2);
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = targets.find((t) => t.type === 'page' && t.url.includes(match));
if (!page) { console.error('no page matching', match); process.exit(2); }
// Never hang a test run (a screenshot or evaluate can stall while the page is reloading).
const HARD_TIMEOUT = setTimeout(() => { console.error('timeout'); process.exit(4); }, Number(process.env.CDP_TIMEOUT_MS || 240000));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
let nextId = 1;
const pending = new Map();
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
};
const send = (method, params = {}) => new Promise((ok) => {
  const id = nextId++; pending.set(id, ok); ws.send(JSON.stringify({ id, method, params }));
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const keyName = (code) => code.startsWith('Key') ? code.slice(3).toLowerCase() : code;

for (const step of stepsArg.split(/\s+/).filter(Boolean)) {
  if (step.startsWith('wait:')) { await sleep(Number(step.slice(5))); continue; }
  if (step.startsWith('tap:')) { // tap:x,y in screenshot (CSS) pixels
    const [x, y] = step.slice(4).split(',').map(Number);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await sleep(150);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await sleep(250); continue;
  }
  const [code, hold = '120'] = step.split('*');
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code, key: keyName(code) });
  await sleep(Number(hold));
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName(code) });
  await sleep(250);
}

const statsJs = `(() => { const o = {}; document.querySelectorAll('[id^="s-"]').forEach((e) => { o[e.id] = e.textContent; }); return o; })()`;
const samples = [];
for (let t = 1; t <= Number(secs); t++) {
  await sleep(1000);
  const s = (await send('Runtime.evaluate', { expression: statsJs, returnByValue: true })).result.result.value;
  samples.push(`${s['s-fps']} fps ${s['s-speed']} ${s['s-ms']}`);
}
if (samples.length) console.log(samples.join('\n'));
if (shot) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(shot, Buffer.from(r.result.data, 'base64'));
  console.log('shot', shot);
}
ws.close();
process.exit(0);
