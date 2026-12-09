// Opens <url> in the test Edge tab whose URL contains <url-substring>, sets the page's #file input to
// <file> exactly as the file picker would (DOM.setFileInputFiles), then samples the stats panel.
//   node edge-pickfile.mjs <port> <url-substring> <url> <file> [seconds=30]
const [port, match, url, file, secs = '30'] = process.argv.slice(2);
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
const evalJs = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

await send('Page.enable');
await send('Page.navigate', { url });
await sleep(4000);
const { root } = (await send('DOM.getDocument')).result;
const { nodeId } = (await send('DOM.querySelector', { nodeId: root.nodeId, selector: process.env.PICK_SELECTOR || '#file' })).result;
const set = await send('DOM.setFileInputFiles', { nodeId, files: [file] });
if (set.error) { console.log(JSON.stringify(set.error)); process.exit(1); }
const statsJs = `(() => { const o = {}; document.querySelectorAll('[id^="s-"]').forEach((e) => { o[e.id] = e.textContent; });
  o.game = document.getElementById('game-status')?.textContent; o.coi = crossOriginIsolated; return o; })()`;
const samples = [];
for (let t = 5; t <= Number(secs); t += 5) {
  await sleep(5000);
  const s = await evalJs(statsJs);
  samples.push({ t, status: s['s-status'], fps: s['s-fps'], speed: s['s-speed'], ms: s['s-ms'], game: s.game, coi: s.coi });
}
console.log(JSON.stringify(samples, null, 1));
ws.close();
process.exit(0);
