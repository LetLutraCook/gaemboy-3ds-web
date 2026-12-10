// Frames emulated in 20 s with the speed limit off. Works on the original GAEMBOY page too.
const fps = () => parseFloat(document.getElementById('s-fps').textContent);
const frames = () => parseInt(document.getElementById('s-frames').textContent, 10);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const normal = fps();
// Time of one emulated frame (emulator + WebGL calls, no waiting) at normal speed.
let work = 0;
for (let i = 0; i < 10; i++) { await wait(500); work += parseFloat(document.getElementById('s-ms').textContent) / 10; }
document.getElementById('throttle').click();
await wait(2000);
const f0 = frames(), t0 = performance.now();
const each = [];
for (let i = 0; i < 20; i++) { await wait(1000); each.push(Math.round(fps())); }
const max = (frames() - f0) / ((performance.now() - t0) / 1000);
document.getElementById('throttle').click();
return JSON.stringify({ normal, work: +work.toFixed(2), max: +max.toFixed(1), ms: +(1000 / max).toFixed(2), each: each.join(' ') });
