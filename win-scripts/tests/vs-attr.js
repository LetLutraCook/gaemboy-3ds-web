const out = {};
for (const t of ['', 'FLOAT', 'BYTE', 'UNSIGNED_BYTE', 'SHORT']) {
  window.__attribType = t;
  let src = (await fetch('/shaders/vs-ca9a87e8.glsl').then((r) => r.text())) + String.fromCharCode(10) + '// nonce ' + Math.random();
  const t0 = performance.now();
  const r = await window.testVs('x', src);
  out[t || 'none'] = r.result + ' total ' + Math.round(performance.now() - t0 - 300) + ' draw+read ' + r.drawMs;
}
return out;
