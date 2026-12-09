// Evaluates a JS file in the GAEMBOY emulator worker of the test Edge through the browser endpoint
// (Target.attachToTarget, flat session) and prints the JSON result.
//   node worker-eval.mjs <port> <js-file>
import { readFileSync } from 'node:fs';
const [port, jsFile] = process.argv.slice(2);
const HARD_TIMEOUT = setTimeout(() => { console.error('timeout'); process.exit(4); }, 30000);
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find((t) => t.type === 'page' && t.url.includes('localhost'));
const worker = list.find((t) => t.type === 'worker' && page && t.parentId === page.id);
if (!worker) { console.error('emulator worker not found'); process.exit(2); }
const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
const ws = new WebSocket(webSocketDebuggerUrl);
await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
let id = 0;
const pending = new Map();
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}, sessionId) => new Promise((ok) => {
  const i = ++id; pending.set(i, ok); ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) }));
});
const att = await send('Target.attachToTarget', { targetId: worker.id, flatten: true });
const sid = att.result?.sessionId;
const res = await send('Runtime.evaluate', { expression: `(async () => { ${readFileSync(jsFile, 'utf8')} })()`, awaitPromise: true, returnByValue: true }, sid);
console.log(JSON.stringify(res.result?.exceptionDetails ? { error: res.result.exceptionDetails.exception?.description } : res.result?.result?.value, null, 1));
await send('Target.detachFromTarget', { sessionId: sid });
ws.close();
process.exit(0);
