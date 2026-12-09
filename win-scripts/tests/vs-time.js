// Times compile+link+first draw of each listed VS (comma list in NAMES) on the current backend.
// TRANSFORM (optional, substituted) is applied to the source; a random comment defeats program caches.
const NAMES = '__NAMES__'.split(',').filter(Boolean);
const out = [];
for (const name of NAMES) {
  let src = (await fetch('/shaders/' + name).then((r) => r.text())).split(String.fromCharCode(13)).join('');
  if (window.__transform) src = window.__transform(src);
  src = src + String.fromCharCode(10) + '// nonce ' + Math.random();
  const t0 = performance.now();
  const r = await window.testVs(name, src);
  out.push(name + ' ' + r.result + ' ' + Math.round(performance.now() - t0 - 300) + 'ms');
}
return out;
