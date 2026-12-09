// Times compile+link+first draw of each listed VS (comma list in NAMES) on the current backend.
// TRANSFORM (optional, substituted) is applied to the source; a random comment defeats program caches.
const NAMES = 'vs-10af751.glsl,vs-17f0fd6c.glsl,vs-1f67346f.glsl,vs-361b67ab.glsl,vs-371cf060.glsl,vs-3781a1ce.glsl,vs-41d58475.glsl,vs-61a07ab9.glsl,vs-630770a.glsl,vs-b0451560.glsl,vs-ca9a87e8.glsl'.split(',').filter(Boolean);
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
