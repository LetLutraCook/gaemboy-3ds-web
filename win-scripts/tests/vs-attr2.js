const NL = String.fromCharCode(10);
const base = await fetch('/shaders/vs-ca9a87e8.glsl').then((r) => r.text());
const out = {};
for (const [k, type, size, ip] of [['float-BYTE', 'BYTE', 4, false], ['ivec4-IPtr-BYTE', 'BYTE', 4, true], ['ivec4-IPtr-SHORT', 'SHORT', 4, true], ['ivec4-IPtr-BYTE3', 'BYTE', 3, true], ['ivec4-IPtr-SHORT2', 'SHORT', 2, true]]) {
  window.__attribType = type; window.__attribSize = size; window.__ipointer = ip;
  let src = ip ? base.split('in vec4 vs_in_typed_reg').join('in ivec4 vs_in_typed_reg') : base;
  src = src + NL + '// nonce ' + Math.random();
  const t0 = performance.now();
  const r = await window.testVs(k, src);
  out[k] = r.result + ' total ' + Math.round(performance.now() - t0 - 300) + ' draw ' + r.drawMs + (r.log ? ' ' + r.log.slice(0, 200) : '');
}
return out;
